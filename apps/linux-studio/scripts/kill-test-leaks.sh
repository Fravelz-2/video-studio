#!/usr/bin/env bash
# Termina procesos/directorios huérfanos dejados por `cargo test` del engine.
set -euo pipefail

ROOT="${HOME}/.local/share/video-studio"
KILLED=0

kill_pgid_file() {
  local f="$1"
  local pid
  pid="$(tr -d ' \n' < "$f" 2>/dev/null || true)"
  if [[ -n "$pid" && "$pid" =~ ^[0-9]+$ ]]; then
    if kill -0 "$pid" 2>/dev/null || kill -0 "-$pid" 2>/dev/null; then
      kill -TERM "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null || true
      sleep 0.2
      kill -KILL "-$pid" 2>/dev/null || kill -KILL "$pid" 2>/dev/null || true
      KILLED=$((KILLED + 1))
      echo "killed pgid $pid (from $f)"
    fi
  fi
  rm -f "$f"
}

while IFS= read -r f; do
  kill_pgid_file "$f"
done < <(find /tmp "$ROOT" -name 'live-ffmpeg.pgid' 2>/dev/null)

kill_pattern() {
  local sig="$1"
  local pattern="$2"
  local label="$3"
  pgrep -af "$pattern" 2>/dev/null | while read -r line; do
    [[ "$line" == *"kill-test-leaks"* ]] && continue
    local pid="${line%% *}"
    kill -"$sig" "$pid" 2>/dev/null && echo "$sig $label pid=$pid"
  done || true
}

for sig in TERM KILL; do
  kill_pattern "$sig" '/tmp/studio-' 'ffmpeg/ffprobe test temp'
  kill_pattern "$sig" 'speech_silence\.m4a' 'ffmpeg/ffprobe fixture'
  kill_pattern "$sig" 'studio-silence-golden' 'ffmpeg/ffprobe golden'
  kill_pattern "$sig" 'faster_whisper|transcribe\.py|detect_face\.py' 'python sidecar test'
  pkill -"$sig" -f 'cargo test.*studio-engine' 2>/dev/null && echo "$sig cargo test studio-engine" || true
done

shopt -s nullglob
for d in /tmp/studio-*; do
  rm -rf "$d"
  echo "removed $d"
done

echo "OK: limpieza hecha (pgid kills: $KILLED)"
