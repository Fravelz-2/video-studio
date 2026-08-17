#!/usr/bin/env bash
# Local doctor: FFmpeg, Whisper, OpenCV, music dir, encoder.
set -euo pipefail
ok() { printf "ok    %s\n" "$1"; }
bad() { printf "falta %s\n" "$1"; }

if command -v ffmpeg >/dev/null; then ok ffmpeg; else bad ffmpeg; fi
if command -v ffprobe >/dev/null; then ok ffprobe; else bad ffprobe; fi
if python3 -c "import faster_whisper" >/dev/null 2>&1; then ok whisper; else bad "whisper (faster_whisper)"; fi
if python3 -c "import cv2" >/dev/null 2>&1; then ok face; else bad "opencv (cv2)"; fi
MUSIC="${HOME}/.local/share/video-studio/music"
if ls "$MUSIC"/*.{mp3,wav,m4a,ogg} >/dev/null 2>&1; then ok music; else bad "music (pon un bed en $MUSIC)"; fi
ENC=$(ffmpeg -hide_banner -encoders 2>/dev/null | grep -o "h264_nvenc\|h264_vaapi" | head -1 || true)
echo "encoder ${ENC:-libx264}"
echo "data    ${HOME}/.local/share/video-studio"
echo "logs    ${HOME}/.local/state/video-studio"
