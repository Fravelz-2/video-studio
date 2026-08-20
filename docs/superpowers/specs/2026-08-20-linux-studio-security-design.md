# Linux Studio — security design (2026-08-20)

## Threat model

| Actor | Capability |
| --- | --- |
| Same-UID local process | Can read `~/.config/video-studio/api-token` if mode allows; call loopback API |
| Misconfigured systemd unit | Could bind `0.0.0.0` if daemon did not re-check inherited FD |
| n8n / Bearer holder | Full Automate + import/export surface on the API |
| Malicious timeline JSON | Could previously pass arbitrary `masterPath` into FFmpeg |

**Trust boundary:** single local desktop user. GUI (Qt) and `video-studio-daemon` share UID, SQLite, and `data_root`.

## Controls

1. **Loopback only** — `parse_bind` and post-systemd `local_addr()` must be loopback or the process exits.
2. **Bearer token** — required on all `/v1` routes; file mode forced to `0600`; comparison is constant-time for equal lengths.
3. **Path sandbox (`fs_guard`)** — export/overlay/audio paths and deletes must canonicalize under `data_root`. Import *source* may be any readable host file; destination always under `uploads/`.
4. **API import** — hardlink → copy only (no symlink) to reduce TOCTOU.
5. **Body limit** — HTTP body max **64 MiB**; large media via `{ "path": "…" }` on the host.
6. **Drawtext** — `fontcolor`/`fill` allowlisted; text escaped for `:`, `\`, `'`, `%`.

## Non-goals

- Internet-facing API, multi-tenant auth, OAuth scopes
- Sandboxing Qt ↔ Rust engine (in-process FFI)
- Full Flatpak confinement redesign

## Success criteria

- Non-loopback listen rejected (bind and socket activation)
- Timeline `masterPath` outside `data_root` → export error
- Malicious `fill` does not appear raw in FFmpeg filters
- `cargo test -p studio-engine -p studio-daemon` green
