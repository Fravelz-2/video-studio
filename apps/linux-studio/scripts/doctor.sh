#!/usr/bin/env bash
# Local doctor: FFmpeg, Whisper, OpenCV, music dir, encoder.
set -euo pipefail
ok() { printf "ok    %s\n" "$1"; }
bad() { printf "falta %s\n" "$1"; }

PY="${PYTHON_BIN:-${HOME}/.local/share/video-studio/venv/bin/python3}"
if [[ ! -x "${PY}" ]]; then PY=python3; fi

if command -v ffmpeg >/dev/null; then ok ffmpeg; else bad ffmpeg; fi
if command -v ffprobe >/dev/null; then ok ffprobe; else bad ffprobe; fi
if "${PY}" -c "import faster_whisper" >/dev/null 2>&1; then ok whisper; else bad "whisper (faster_whisper)"; fi
if "${PY}" -c "import cv2" >/dev/null 2>&1; then ok face; else bad "opencv (cv2)"; fi
MUSIC="${HOME}/.local/share/video-studio/music"
BED="${MUSIC}/bed.mp3"
if [[ -f "${BED}" ]]; then ok "music (bed.mp3)"; elif ls "$MUSIC"/*.{mp3,wav,m4a,ogg} >/dev/null 2>&1; then ok music; else bad "music (bed.mp3 en $MUSIC)"; fi
if command -v zip >/dev/null; then ok zip; else bad zip; fi
API_CODE="$(curl -sS -o /dev/null -w "%{http_code}" --connect-timeout 1 "http://127.0.0.1:9473/v1/health" 2>/dev/null || echo 000)"
if [[ "${API_CODE}" == "401" || "${API_CODE}" == "200" ]]; then ok "API local (:9473)"; else bad "API local (video-studio-daemon)"; fi
ENC=$(ffmpeg -hide_banner -encoders 2>/dev/null | grep -o "h264_nvenc\|h264_vaapi" | head -1 || true)
echo "python  ${PY}"
echo "encoder ${ENC:-libx264}"
echo "data    ${HOME}/.local/share/video-studio"
echo "logs    ${HOME}/.local/state/video-studio"
