# Linux Studio v1 — cierre post-auditoría (implementado)

> Plan de ejecución derivado de la auditoría 2026-08-17. Sustituye checkboxes obsoletos en `2026-08-17-linux-studio-completion.md`.

**Goal:** Loop diario offline: sidecars → Talking Head → editor → export usable.

## Fase 0 — Sidecars y first-run

- [x] `onFirstRun()` con Instalar / Doctor / Más tarde
- [x] `face_sidecar_path` → `~/.local/share/video-studio/python/`
- [x] Preset default `talking-head-short`
- [x] `setup-sidecars.sh` + `install-user.sh` generan `bed.mp3`
- [x] `doctor.sh` comprueba `bed.mp3` y `zip`

## Fase 1 — Automate

- [x] Whisper fail-closed (`steps.rs`)
- [x] `mix_bed_music` conserva vídeo
- [x] ZIP solo si existe; copy.json en export; warnings
- [x] `openInEditor` sin duplicar; SRT del job
- [x] `update_job_review`; resume en subcarpeta job
- [x] TTFPS en status bar; copy ES review
- [x] Smoke talking-head estricto si hay Whisper

## Fase 2 — Timeline model

- [x] `sourceIn`, `masterPath`, `timelineStart` en JSON
- [x] Trim/move/split/ripple linked
- [x] Export usa `sourceIn` + `masterPath`

## Fase 3 — Export / preview

- [x] VAAPI un `-vf`; aspecto por altura
- [x] drawtext fontsize por rect
- [x] mpv sub-file + eq; proxy con audio
- [x] No quemar placeholder SRT

## Fase 4 — Captura / biblioteca

- [x] CapturePanel sin portal falso; stop SIGTERM
- [x] UserMediaTab picker carpeta
- [x] Rail Captura → tab Grabar

## Fase 5 — Empaque

- [x] install-user ejecuta setup-sidecars
- [x] Flatpak xdg-data + CI lint honesto
- [x] CHANGELOG actualizado

## Verificación

```bash
cd apps/linux-studio
./scripts/build-release.sh
./scripts/setup-sidecars.sh
./scripts/doctor.sh
cargo test --release -p studio-engine
./scripts/ci-smoke.sh
```

## DEFER (sin cambios)

Prompt-to-video, mockups 3D, keyframes, LUTs, tema claro, webcam in-app, preview multi-clip compositor.
