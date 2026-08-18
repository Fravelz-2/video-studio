#!/usr/bin/env bash
# Smoke: API local (auth + import path + enqueue silence-only + poll).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

FIXTURE="${ROOT}/crates/studio-engine/tests/fixtures/speech_silence.m4a"
if [[ ! -f "${FIXTURE}" ]]; then
  echo "falta fixture ${FIXTURE}" >&2
  exit 1
fi

cargo build -p studio-daemon
BIN="${ROOT}/target/debug/video-studio-daemon"
if [[ ! -x "${BIN}" ]]; then
  BIN="${ROOT}/target/release/video-studio-daemon"
fi

DATA="$(mktemp -d /tmp/studio-api-smoke-XXXXXX)"
TOKEN="smoke-token"
BIND="127.0.0.1:19473"
BASE="http://${BIND}"
export VIDEO_STUDIO_DATA_ROOT="${DATA}"
export VIDEO_STUDIO_API_TOKEN="${TOKEN}"
export VIDEO_STUDIO_API_BIND="${BIND}"

cleanup() {
  if [[ -n "${DAEMON_PID:-}" ]]; then
    kill "${DAEMON_PID}" 2>/dev/null || true
    wait "${DAEMON_PID}" 2>/dev/null || true
  fi
  rm -rf "${DATA}"
}
trap cleanup EXIT

"${BIN}" &
DAEMON_PID=$!

ok=0
for _ in $(seq 1 50); do
  code="$(curl -sS -o /dev/null -w "%{http_code}" --connect-timeout 1 "${BASE}/v1/health" || true)"
  if [[ "${code}" == "401" || "${code}" == "200" ]]; then
    ok=1
    break
  fi
  sleep 0.1
done
if [[ "${ok}" != 1 ]]; then
  echo "daemon no respondió en ${BASE}" >&2
  exit 1
fi

unauth="$(curl -sS -o /dev/null -w "%{http_code}" "${BASE}/v1/health")"
if [[ "${unauth}" != "401" ]]; then
  echo "esperado 401 sin token, got ${unauth}" >&2
  exit 1
fi

auth=( -H "Authorization: Bearer ${TOKEN}" -H "Content-Type: application/json" )
health="$(curl -sS -o /dev/null -w "%{http_code}" "${auth[@]}" "${BASE}/v1/health")"
if [[ "${health}" != "200" ]]; then
  echo "health con token: ${health}" >&2
  exit 1
fi

proj="$(curl -sS "${auth[@]}" -d '{"name":"smoke"}' "${BASE}/v1/projects")"
pid="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])' <<<"${proj}")"
asset="$(curl -sS "${auth[@]}" -d "{\"path\":\"${FIXTURE}\",\"prefer_copy\":true}" "${BASE}/v1/projects/${pid}/assets")"
aid="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])' <<<"${asset}")"
job="$(curl -sS "${auth[@]}" -d "{\"asset_id\":\"${aid}\",\"preset\":\"silence-only\"}" "${BASE}/v1/projects/${pid}/jobs")"
jid="$(python3 -c 'import json,sys; print(json.load(sys.stdin)["id"])' <<<"${job}")"

status=""
for _ in $(seq 1 120); do
  detail="$(curl -sS "${auth[@]}" "${BASE}/v1/jobs/${jid}")"
  status="$(python3 -c 'import json,sys; print(json.load(sys.stdin).get("status",""))' <<<"${detail}")"
  if [[ "${status}" == "done" || "${status}" == "failed" || "${status}" == "cancelled" ]]; then
    break
  fi
  sleep 0.5
done
if [[ "${status}" != "done" ]]; then
  echo "job ${jid} no terminó ok: ${status}" >&2
  echo "${detail:-}" >&2
  exit 1
fi

echo "OK smoke-api-local job=${jid} data=${DATA}"
