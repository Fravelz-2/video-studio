#!/usr/bin/env bash
# Install Video Studio for the current user (application menu).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN_SRC="${ROOT}/build-release/video-studio"
ENGINE_SO="${ROOT}/target/release/libstudio_engine.so"
DAEMON_SRC="${ROOT}/target/release/video-studio-daemon"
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
if [[ ! -x "${DAEMON_SRC}" ]]; then
  echo "Falta video-studio-daemon. Ejecuta: ${ROOT}/scripts/build-release.sh" >&2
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
install -Dm755 "${DAEMON_SRC}" "${LOCAL_BIN}/video-studio-daemon"
MCP_SRC="${ROOT}/target/release/video-studio-mcp"
if [[ -x "${MCP_SRC}" ]]; then
  install -Dm755 "${MCP_SRC}" "${LOCAL_BIN}/video-studio-mcp"
fi

UNIT_DIR="${HOME}/.config/systemd/user"
mkdir -p "${UNIT_DIR}"
cat > "${UNIT_DIR}/video-studio-daemon.socket" <<EOF
[Unit]
Description=Video Studio API socket (n8n)

[Socket]
ListenStream=127.0.0.1:9473
Accept=no

[Install]
WantedBy=sockets.target
EOF
cat > "${UNIT_DIR}/video-studio-daemon.service" <<EOF
[Unit]
Description=Video Studio API local (n8n)
Requires=video-studio-daemon.socket
After=video-studio-daemon.socket

[Service]
Type=simple
ExecStart=${LOCAL_BIN}/video-studio-daemon
Restart=on-failure
RestartSec=2
Environment=PYTHON_BIN=${HOME}/.local/share/video-studio/venv/bin/python3
# Idle exit (15m) is built into the daemon when socket-activated.
# Override: Environment=VIDEO_STUDIO_DAEMON_IDLE_SECS=300
EOF
systemctl --user daemon-reload 2>/dev/null || true
# Migrate: stop always-on service; keep only socket listening.
systemctl --user disable --now video-studio-daemon.service 2>/dev/null || true
systemctl --user enable --now video-studio-daemon.socket 2>/dev/null || true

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
Exec=${WRAPPER} %F
Icon=video-studio
Terminal=false
Categories=AudioVideo;Video;AudioVideoEditing;
MimeType=application/x-videostudio-project;
StartupNotify=true
Keywords=video;editor;ffmpeg;nle;
EOF

MIME_DIR="${HOME}/.local/share/mime/packages"
mkdir -p "${MIME_DIR}"
install -Dm644 "${ROOT}/resources/video-studio-mime.xml" "${MIME_DIR}/video-studio.xml"
update-mime-database "${HOME}/.local/share/mime" 2>/dev/null || true

update-desktop-database "${APPS}" 2>/dev/null || true
gtk-update-icon-cache -f -t "${HOME}/.local/share/icons/hicolor" 2>/dev/null || true
echo "OK: ${APPS}/video-studio.desktop"
echo "API: socket 127.0.0.1:9473 → systemctl --user enable --now video-studio-daemon.socket"
echo "     (el proceso solo arranca con tráfico; idle ~15m)"
echo "Docs: ${ROOT}/docs/n8n-local.md"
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
