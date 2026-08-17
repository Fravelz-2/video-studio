#!/usr/bin/env bash
# Smoke Automate A (Talking Head MVP) against the audio fixture.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
cargo test --release -p studio-engine talking_head_mvp_job_exports -- --nocapture
echo "OK smoke talking-head"
