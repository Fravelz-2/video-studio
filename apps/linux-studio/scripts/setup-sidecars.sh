#!/usr/bin/env bash
# Install optional Python sidecars (Whisper ASR, OpenCV face detect).
# Uses a venv — Arch PEP 668 blocks pip --user.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DATA="${HOME}/.local/share/video-studio"
MUSIC="${DATA}/music"
BED="${MUSIC}/bed.mp3"
VENV="${DATA}/venv"
PY="${VENV}/bin/python3"

echo "==> venv ${VENV}"
python3 -m venv "${VENV}"
"${PY}" -m pip install --upgrade pip
"${PY}" -m pip install -r "${ROOT}/python/requirements.txt"

echo "==> python scripts -> ${DATA}/python"
mkdir -p "${DATA}/python"
install -Dm644 "${ROOT}/python/transcribe.py" "${DATA}/python/transcribe.py"
install -Dm644 "${ROOT}/python/detect_face.py" "${DATA}/python/detect_face.py"

echo "==> music dir"
mkdir -p "${MUSIC}"
if [[ ! -f "${BED}" ]]; then
  echo "==> generar bed.mp3 (60s)"
  ffmpeg -hide_banner -loglevel error -y \
    -f lavfi -i "sine=frequency=220:duration=60" \
    -c:a libmp3lame -q:a 9 "${BED}" || true
fi
if [[ ! -f "${BED}" ]]; then
  echo "Pon un bed en ${MUSIC}/ (p. ej. bed.mp3) para presets con música."
fi

echo "OK sidecars (PYTHON_BIN=${PY}). Ejecuta: ./scripts/doctor.sh"
