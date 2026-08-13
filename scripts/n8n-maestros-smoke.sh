#!/usr/bin/env bash
# Smoke: 1 MP4 → proyecto Maestros vía API (from-template).
# Usage: ./scripts/n8n-maestros-smoke.sh /path/to/clip.mp4 [texto]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
if [[ -f "$ROOT/.env" ]]; then
  TOKEN_FROM_ENV="$(grep -E '^STUDIO_API_TOKEN=' "$ROOT/.env" | head -1 | cut -d= -f2- | tr -d '"' | tr -d "'")"
  TOKEN="${STUDIO_API_TOKEN:-$TOKEN_FROM_ENV}"
else
  TOKEN="${STUDIO_API_TOKEN:?STUDIO_API_TOKEN required}"
fi

BASE="${STUDIO_BASE_URL:-${BASE:-http://127.0.0.1:3010}}"
VIDEO="${1:?usage: $0 /path/to/clip.mp4 [texto]}"
TEXTO="${2:-$(basename "$VIDEO" .mp4 | tr '-_' ' ')}"

if [[ -z "${TOKEN}" ]]; then
  echo "STUDIO_API_TOKEN empty" >&2
  exit 1
fi
if [[ ! -f "$VIDEO" ]]; then
  echo "file not found: $VIDEO" >&2
  exit 1
fi

echo "BASE=$BASE"
echo "VIDEO=$VIDEO"
echo "TEXTO=$TEXTO"

UPLOAD=$(curl -sS -X POST "$BASE/api/assets" \
  -H "Authorization: Bearer $TOKEN" \
  -F "file=@${VIDEO}")
ASSET_ID=$(echo "$UPLOAD" | jq -r '.asset.id // empty')
if [[ -z "$ASSET_ID" ]]; then
  echo "upload failed:" >&2
  echo "$UPLOAD" | jq . >&2 || echo "$UPLOAD" >&2
  exit 1
fi
echo "assetId=$ASSET_ID"

PROJECT=$(curl -sS -X POST "$BASE/api/projects/from-template" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "$(jq -n \
    --arg tid "tpl_user_maestros_day4" \
    --arg name "Maestros — $TEXTO" \
    --arg texto "$TEXTO" \
    --arg video "$ASSET_ID" \
    '{templateId:$tid,name:$name,values:{texto:$texto,video:$video}}')")
PROJECT_ID=$(echo "$PROJECT" | jq -r '.project.id // empty')
if [[ -z "$PROJECT_ID" ]]; then
  echo "from-template failed:" >&2
  echo "$PROJECT" | jq . >&2 || echo "$PROJECT" >&2
  exit 1
fi

echo "OK projectId=$PROJECT_ID edit=$BASE/edit/$PROJECT_ID"
echo "$PROJECT" | jq '{warnings}'
