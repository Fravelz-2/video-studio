#!/usr/bin/env bash
# Reproducible Release build for Video Studio (Linux native).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

echo "==> cargo test --release"
cargo test --release --workspace

echo "==> cargo build studio-engine (staticlib)"
cargo build --release -p studio-engine

echo "==> cargo build video-studio-daemon"
cargo build --release -p studio-daemon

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
