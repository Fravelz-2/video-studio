# AI providers

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

## Policy

**Local-first.** Cloud providers require explicit env keys and a UI badge “Cloud ASR”.

## Matrix

| Capability | Local default | Cloud optional | Fallback |
| --- | --- | --- | --- |
| ASR | faster-whisper / whisper.cpp (`small`) | OpenAI Whisper API | Captions step skipped with warning |
| Silence | FFmpeg `silencedetect` | — | — |
| Face / reframe | Heuristic center; MediaPipe later | — | Center crop |
| Copywriting | Small local LLM later | OpenAI / compatible | Template from first sentence |
| Thumbnails | OpenCV/ffmpeg frame scoring | — | Midpoint frame |
| Noise | FFmpeg `afftdn` / `arnndn` | — | Skip |
| B-roll | — | Stock API / image gen later | Manual only |

## Cost control

- Default `WHISPER_MODE=local`.
- Cap cloud ASR minutes via env `CLOUD_ASR_MAX_MINUTES_PER_DAY`.
- Log provider + estimated cost in job result stats when cloud used.

## Model artifacts

Local Whisper models live under `storage/models/` (gitignored). First run downloads with progress in worker log.

## Security

- No media uploaded to cloud unless user enabled cloud mode for that job.
- API keys only in `.env`.
- Private GitHub repo; no telemetry required (`REACT_DOCTOR_TELEMETRY=0`).
