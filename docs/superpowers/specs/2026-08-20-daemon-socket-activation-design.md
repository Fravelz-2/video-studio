# Daemon socket activation (idle)

## Goal

`video-studio-daemon` must not run at login. Port `127.0.0.1:9473` stays available for n8n via systemd socket activation; the process starts on first request and exits after idle.

## Design

- `video-studio-daemon.socket` listens on `127.0.0.1:9473`, enabled at user login.
- `video-studio-daemon.service` is socket-activated only (no `WantedBy=default.target`).
- Daemon accepts `LISTEN_FDS` from systemd; otherwise binds as today (foreground/dev).
- Idle exit default: **15 minutes** without HTTP activity and without `queued`/`running` jobs (`VIDEO_STUDIO_DAEMON_IDLE_SECS`).
- `install-user.sh` + docs updated; migrate existing installs to socket.

## Out of scope

- Changing n8n workflows or auth.
- GUI spawning its own daemon child.
