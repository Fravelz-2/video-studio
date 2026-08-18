# Product vision

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

## Promise

**Video Studio** turns raw recordings into publish-ready videos with minimal clicks. Automation is the default path; the timeline is there when you need taste and precision.

One sentence: *Upload once, automate the boring edits, tweak only what matters, export everywhere.*

## Who it is for

| Persona | Need | Primary surface |
| --- | --- | --- |
| Solo creator (primary) | Ship Shorts/Reels/YouTube weekly without CapCut Pro / Descript bills | Automate → light Edit |
| Podcast / talking-head author | Silence cuts, captions, vertical crops, thumbnails | Presets |
| Future power user | Multi-track, color, B-roll, keyboard-driven edit | Edit |
| Future team / SaaS | Shared projects, quotas, API | Later phase (not v1) |

## Problems we solve

- Manual silence cutting wastes hours every week.
- Captions, vertical reframes, and thumbnails are repetitive.
- Cloud editors charge per seat or per minute of AI.
- “Full Premiere clones” take years; creators need a **pipeline**, not 400 tools on day one.

## Product principles

1. **Automation first** — the happy path is a preset pipeline, not an empty timeline.
2. **One project model** — Automate, Edit, and AI all mutate the same `Project`.
3. **Hybrid honesty** — preview is fast in the browser; final quality comes from native FFmpeg on a worker.
4. **Local-first for v1, cloud-ready** — personal machine + Postgres + `storage/` (or R2 when `MEDIA_BACKEND=r2`); private repo. See ADR [0004](../adr/0004-cloud-postgres-auth-r2.md).
5. **Speed as a feature** — time-to-first-Short is the north-star metric.
6. **Progressive disclosure** — advanced tools appear as the user needs them; docs still describe the full catalog.

## Ideal finished product (north star)

A private web app where you can:

- Drag a long raw MP4 and run **Talking Head → Short** in one click.
- Watch live pipeline progress (silence → ASR → captions → zoom → music → vertical → thumb → copy).
- Open the result in a CapCut-class timeline: multi-track video/audio/captions/overlays, ripple edit, snapping, undo.
- Re-run or tweak individual AI steps without redoing the whole job.
- Export 16:9, 9:16, and 1:1; burn or soft-subtitles; download SRT + thumbnail + suggested title/description/hashtags.
- Keep media on disk under `storage/`; never upload to a third party unless you opt into a cloud provider key.

## Non-goals (v1–P4)

- Collaborative real-time editing.
- Billing, orgs, SSO.
- Mobile native apps.
- Replacing DaVinci Resolve for color-critical cinema work.
- Remotion as the primary render engine (motion graphics may come later as an optional path).

## Success looks like

For the primary user: a 20–40 minute talking-head recording becomes a captioned vertical Short in **under 10 minutes of wall clock** and **under 5 intentional clicks**, with optional timeline polish afterward.

## Brand / UX tone

Calm, dense, tool-like — closer to a DAW/NLE than a marketing landing page. `/` opens Studio with **IA / Procesar** (`homeMode`: dropzone + presets); `/edit/[id]` is the full timeline. Spanish UI copy is fine for personal use; code, commits, and docs stay in English.
