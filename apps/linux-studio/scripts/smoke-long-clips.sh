#!/usr/bin/env bash
# Smoke Automate C (podcast clips → review → resume).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
cargo test --release -p studio-engine podcast_clips_awaiting_review_then_resume -- --nocapture
echo "OK smoke long-clips"
