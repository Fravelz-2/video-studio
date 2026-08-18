# Linux Studio — Changelog

## Unreleased

### Added
- First-run accionable: instalar sidecars o posponer; Doctor con bed.mp3
- Automate fail-closed: Whisper/ASR, bed-music conserva vídeo, ZIP honesto
- Abrir en editor: un clip, módulo Editar, SRT del job
- Review C: persistencia keep/in/out, exports en `exports/{job_id}/`
- Timeline: `sourceIn` + `masterPath`; split/ripple linked A/V
- Preview: proxy con audio, subtítulos mpv, look eq en mpv
- Preview fluido: proxy CFR 30 fps (corrige VFR/DTS de grabaciones móviles); no aplicar `vf=eq` en look identidad
- Export: aspecto 9:16/1:1 por altura, drawtext por rect, skip placeholder SRT
- Captura: wf-recorder sin `-p` falso; stop SIGTERM
- Disco: picker de carpeta scanRoot
- install-user + setup-sidecars generan bed.mp3; doctor comprueba zip
- `enqueue_job(..., skip_bed)` omite cama de música cuando el checkbox está off

### Changed
- Preset por defecto: Talking Head (completo); MVP renombrado
- TTFPS en status bar
- UX honesty: rail Auto/Editar/Subs/Captura; copy ES; trim A/V; Automate drop real
- Timeline visible: solo Vídeo + Audio; canvas solo títulos; Inspector sin FX/Rot
- JobCard es el progreso; cola es historial; Revisión solo con `awaiting_review`
- Captura auto-selecciona el clip en Automate; atajos no roban campos de texto

### Ops
- GitHub Actions workflow with `ci-smoke.sh`
- Flatpak manifest + CI lint (build local)
- `bench-scrub.sh` for manual proxy seek checks
