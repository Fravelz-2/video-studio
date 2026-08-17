#!/usr/bin/env bash
# Install optional Python sidecars (Whisper ASR, OpenCV face detect).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA="${HOME}/.local/share/video-studio"
MUSIC="${DATA}/music"

echo "==> pip install sidecars (user)"
python3 -m pip install --user -r "${ROOT}/python/requirements.txt"

echo "==> python scripts -> ${DATA}/python"
mkdir -p "${DATA}/python"
install -Dm644 "${ROOT}/python/transcribe.py" "${DATA}/python/transcribe.py"
install -Dm644 "${ROOT}/python/detect_face.py" "${DATA}/python/detect_face.py"

echo "==> music dir"
mkdir -p "${MUSIC}"
if ! ls "${MUSIC}"/*.{mp3,wav,m4a,ogg} >/dev/null 2>&1; then
  echo "Pon un bed en ${MUSIC}/ (p. ej. bed.mp3) para presets con música."
fi

echo "OK sidecars. Ejecuta: ./scripts/doctor.sh"
