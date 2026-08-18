# Success metrics

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

## North-star

**Time to first publishable Short (TTFPS)** — wall-clock from file drop to downloadable vertical MP4 with captions, on a mid-range laptop, for a 20-minute 1080p talking-head source.

| Target | Phase |
| --- | --- |
| Measured and logged | P2 |
| < 15 min for 20 min source (local Whisper small) | P4 |
| < 10 min with tuned presets / optional cloud ASR | P6 |

## Product KPIs (personal use)

| Metric | Definition | Target |
| --- | --- | --- |
| Clicks to Process | From landing to job start | ≤ 3 |
| Pipeline success rate | Jobs completed / started | ≥ 95% after P4 |
| Manual edit time saved | Hours/week vs CapCut baseline | ≥ 50% for talking-head |
| Re-export without re-upload | Supported | 100% of projects |
| Crash-free preview session | Edit sessions without white screen | ≥ 99% |

## Engineering KPIs

| Metric | Target |
| --- | --- |
| `pnpm doctor` (react-doctor) score | Track; no new high-severity issues on main |
| Typecheck | Clean on CI / pre-push locally |
| Job progress granularity | At least one update per pipeline step |
| Max upload (local) | Documented limit (default 8 GB disk-dependent) |

## Qualitative

- Automate feels “one shot.”
- Opening in editor never loses cuts/captions already produced.
- Errors name the failing step and suggest a fix (e.g. “FFmpeg missing”, “Whisper model download failed”).

## Instrumentation (ideal)

- Structured job events: `job.started`, `step.started`, `step.completed`, `job.failed`, `job.completed`.
- `job.completed` includes `ttfpsSec` (wall-clock from claim/start to finish) and is mirrored in job `result.stats.ttfpsSec`.
- Local JSONL log under `storage/logs/jobs.jsonl` (no third-party analytics required in v1).
