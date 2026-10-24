#!/usr/bin/env bash
# Build Release completo. Por defecto SIN tests (rápido). Usa --test antes de release/PR.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

WITH_TESTS=0
for arg in "$@"; do
  case "$arg" in
    --test | --with-tests) WITH_TESTS=1 ;;
    -h | --help)
      echo "Uso: $0 [--test]"
      echo "  Sin flags: compila Release (igual que build-quick.sh)"
      echo "  --test:    corre cargo test --release antes (lento; puede colgar si hay ffmpeg zombi)"
      exit 0
      ;;
  esac
done

if [[ "$WITH_TESTS" == 1 ]]; then
  echo "==> limpiando procesos huérfanos de tests"
  if [[ -x "${ROOT}/scripts/kill-test-leaks.sh" ]]; then
    "${ROOT}/scripts/kill-test-leaks.sh" || true
  fi
  echo "==> cargo test --release"
  cargo test --release --workspace -- --test-threads=1
fi

echo "==> cargo build studio-engine (staticlib)"
cargo build --release -p studio-engine

echo "==> cargo build video-studio-daemon"
cargo build --release -p studio-daemon

echo "==> cargo build video-studio-mcp"
cargo build --release -p studio-mcp

BUILD_DIR="${ROOT}/build-release"
mkdir -p "$BUILD_DIR"
cd "$BUILD_DIR"

echo "==> cmake (Release)"
cmake -G Ninja \
  -DCMAKE_BUILD_TYPE=Release \
  -DSTUDIO_CARGO_PROFILE=release \
  "$ROOT"

echo "==> ninja video-studio"
ninja video-studio

echo "OK: ${BUILD_DIR}/video-studio"
