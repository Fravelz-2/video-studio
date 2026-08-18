#!/usr/bin/env bash
# Install Video Studio for the current user (application menu).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN_SRC="${ROOT}/build-release/video-studio"
ENGINE_SO="${ROOT}/target/release/libstudio_engine.so"
LOCAL_BIN="${HOME}/.local/bin"
APPS="${HOME}/.local/share/applications"
ICONS="${HOME}/.local/share/icons/hicolor/scalable/apps"
WRAPPER="${LOCAL_BIN}/video-studio"

if [[ ! -x "${BIN_SRC}" ]]; then
  echo "No hay binario. Ejecuta: ${ROOT}/scripts/build-release.sh" >&2
  exit 1
fi
if [[ ! -f "${ENGINE_SO}" ]]; then
  echo "Falta libstudio_engine.so" >&2
  exit 1
fi

mkdir -p "${LOCAL_BIN}" "${APPS}" "${ICONS}"

cat > "${WRAPPER}" <<EOF
#!/usr/bin/env bash
export LD_LIBRARY_PATH="${ROOT}/target/release:\${LD_LIBRARY_PATH:-}"
export LC_NUMERIC=C
if [[ -x "${HOME}/.local/share/video-studio/venv/bin/python3" ]]; then
  export PYTHON_BIN="${HOME}/.local/share/video-studio/venv/bin/python3"
fi
exec "${BIN_SRC}" "\$@"
EOF
chmod +x "${WRAPPER}"

SHARE="${HOME}/.local/share/video-studio"
mkdir -p "${SHARE}/python" "${SHARE}/music"
install -Dm644 "${ROOT}/python/transcribe.py" "${SHARE}/python/transcribe.py"
install -Dm644 "${ROOT}/python/detect_face.py" "${SHARE}/python/detect_face.py"

install -Dm644 "${ROOT}/resources/icons/video-studio.svg" "${ICONS}/video-studio.svg"

cat > "${APPS}/video-studio.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Video Studio
Comment=Studio de vídeo nativo Linux (offline)
Exec=${WRAPPER}
Icon=video-studio
Terminal=false
Categories=AudioVideo;Video;AudioVideoEditing;
StartupNotify=true
Keywords=video;editor;ffmpeg;nle;
EOF

update-desktop-database "${APPS}" 2>/dev/null || true
gtk-update-icon-cache -f -t "${HOME}/.local/share/icons/hicolor" 2>/dev/null || true
echo "OK: ${APPS}/video-studio.desktop"
echo ""
echo "==> sidecars (Whisper, OpenCV, bed.mp3)"
if [[ -x "${ROOT}/scripts/setup-sidecars.sh" ]]; then
  "${ROOT}/scripts/setup-sidecars.sh" || echo "Sidecars: ejecuta manualmente ${ROOT}/scripts/setup-sidecars.sh"
fi
echo ""
echo "Siguiente: ${ROOT}/scripts/doctor.sh"
if [[ -x "${ROOT}/scripts/doctor.sh" ]]; then
  "${ROOT}/scripts/doctor.sh" || true
fi
