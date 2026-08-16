# Preview spike — 2026-08-16

Fixture: ffmpeg `testsrc2` 1080p30 + sine, 8s; proxy scale 540p.

## libmpv (winner)

- Proxy seek→1 frame p50 ≈ 94 ms, p95 ≈ 102 ms
- Master seek p95 ≈ 202 ms
- Embed: QOpenGLWidget + `mpv_render_context` (straightforward)
- Audio: `ao=pipewire,pulse,alsa`
- HW: `hwdec=auto`

## GStreamer (discarded)

- Naive seek microbench invalid (no frame wait)
- appsink pull after seek: **no sample** within 2s on this setup
- No `vah264dec` / `vaapih264dec` plugins installed

**Choice: libmpv only.**
