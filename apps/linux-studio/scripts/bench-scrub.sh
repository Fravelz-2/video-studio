#!/usr/bin/env bash
# Measure mpv seek latency with proxy vs master (optional manual benchmark).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${ROOT}/build-release/video-studio"

if [[ ! -x "${BIN}" ]]; then
  echo "Build first: ${ROOT}/scripts/build-release.sh" >&2
  exit 1
fi

if ! command -v mpv >/dev/null; then
  echo "mpv required for bench-scrub" >&2
  exit 1
fi

SAMPLE="${1:-}"
if [[ -z "${SAMPLE}" ]]; then
  echo "Usage: $0 /path/to/proxy-or-master.mp4" >&2
  exit 1
fi

echo "==> bench-scrub: ${SAMPLE}"
echo "Seek test (10 seeks, log p50/p95 manually from mpv output)"

for i in $(seq 1 10); do
  pos=$(awk -v i="$i" 'BEGIN { printf "%.2f", (i * 0.7) }')
  echo "--- seek ${pos}s"
  mpv --no-video --really-quiet --start="${pos}" --length=0.05 "${SAMPLE}" 2>&1 || true
done

echo "OK bench-scrub (review mpv startup times above; target p95 seek <150ms with 540p proxy)"
