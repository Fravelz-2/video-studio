#!/usr/bin/env bash
# Lanza el MCP local (stdio). No abre puerto.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${ROOT}/target/release/video-studio-mcp"
if [[ ! -x "${BIN}" ]]; then
  echo "falta ${BIN} — corre ./scripts/build-release.sh" >&2
  exit 1
fi
export VIDEO_STUDIO_AGENT_DIR="${VIDEO_STUDIO_AGENT_DIR:-${ROOT}/agent}"
exec "${BIN}"
