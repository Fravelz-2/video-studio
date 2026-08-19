#!/usr/bin/env bash
# CI smoke: Rust unit/integration tests that do not require Whisper/OpenCV sidecars.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
cargo test --release -p studio-engine -- --test-threads=1
./scripts/smoke-talking-head.sh
./scripts/smoke-long-clips.sh
echo "OK ci-smoke"
