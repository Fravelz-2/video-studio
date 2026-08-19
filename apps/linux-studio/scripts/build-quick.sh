#!/usr/bin/env bash
# Recompila la app local SIN tests (uso diario — segundos, no minutos).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PROFILE="${1:-release}"
case "$PROFILE" in
  release | debug) ;;
  *)
    echo "Uso: $0 [release|debug]" >&2
    exit 1
    ;;
esac

if pgrep -x video-studio >/dev/null 2>&1; then
  echo "AVISO: Video Studio está abierto. Ciérralo antes de recompilar para evitar bloqueos raros." >&2
fi

CARGO_FLAG="--release"
CMAKE_TYPE="Release"
BUILD_DIR="${ROOT}/build-release"
if [[ "$PROFILE" == "debug" ]]; then
  CARGO_FLAG=""
  CMAKE_TYPE="Debug"
  BUILD_DIR="${ROOT}/build-debug"
fi

echo "==> cargo build studio-engine (${PROFILE})"
# shellcheck disable=SC2086
cargo build $CARGO_FLAG -p studio-engine

echo "==> cargo build video-studio-daemon (${PROFILE})"
# shellcheck disable=SC2086
cargo build $CARGO_FLAG -p studio-daemon

mkdir -p "$BUILD_DIR"
cd "$BUILD_DIR"

echo "==> cmake (${CMAKE_TYPE})"
cmake -G Ninja \
  -DCMAKE_BUILD_TYPE="$CMAKE_TYPE" \
  -DSTUDIO_CARGO_PROFILE="$PROFILE" \
  "$ROOT"

echo "==> ninja video-studio"
ninja video-studio

echo "OK: ${BUILD_DIR}/video-studio"
echo "Ejecutar: ${BUILD_DIR}/video-studio"
