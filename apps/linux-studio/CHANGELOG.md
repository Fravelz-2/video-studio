# Linux Studio — Changelog

## Unreleased

### Added
- First-run accionable: instalar sidecars o posponer; Doctor con bed.mp3
- Automate fail-closed: Whisper/ASR, bed-music conserva vídeo, ZIP honesto
- Abrir en editor: un clip, módulo Editar, SRT del job
- Review C: persistencia keep/in/out, exports en `exports/{job_id}/`
- Timeline: `sourceIn` + `masterPath`; split/ripple linked A/V
- Preview: proxy con audio, subtítulos mpv, look eq en mpv
- Export: aspecto 9:16/1:1 por altura, drawtext por rect, skip placeholder SRT
- Captura: wf-recorder sin `-p` falso; stop SIGTERM
- Disco: picker de carpeta scanRoot
- install-user + setup-sidecars generan bed.mp3; doctor comprueba zip

### Changed
- Preset por defecto: Talking Head (completo); MVP renombrado
- TTFPS en status bar

### Ops
- GitHub Actions workflow with `ci-smoke.sh`
- Flatpak manifest + CI lint (build local)
- `bench-scrub.sh` for manual proxy seek checks
