# Product focus (post-audit 2026-08-13)

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

Harden Automate A/C; keep editor polish honest (Studio vs worker). Derived from the 2026-08-13 audit.

## Plans (Gratis / Pro)

**Not a commercial sale.** `User.plan` is flipped by the programmer (`pnpm user:set-plan`) to:

1. Give extra quality / quotas to specific people.
2. Cap storage, concurrent renders, and source duration so Postgres / R2 / Railway do not start billing unexpectedly.

No Stripe. Default new Google accounts = Gratis. Machine token (`STUDIO_API_TOKEN`) = system user, Pro.

## Invest (in order)

1. **A — Talking Head → Short** — reliability, ASR readiness, pack quality, TTFPS in `storage/logs/jobs.jsonl`, clear step errors + retry.
2. **C — Long / Podcast → clips** — review gate, scoring, clip packs; validate with `pnpm smoke:long-clips` and real uploads.
3. **Editor last-mile** — open Automate result into Subs/IA (`?module=`), edit cues, re-export. Clip FX / masks / transitions stay **preview + Studio export only**.
4. **Ops** — `pnpm doctor:env`, smoke scripts, worker on PATH, cancel/kill FFmpeg.

## Freeze (do not productize now)

| Area | Rule |
| --- | --- |
| **B — Prompt → video** | Hidden from Automate UI, `/api/presets`, and `POST /api/jobs` unless `ENABLE_PROMPT_TO_VIDEO=1`. Synthetic TTS/visuals only. |
| **Mockups 3D / OpenVid chrome** | Available, satellite; no feature expansion. PolyForm Noncommercial — personal/non-sale use; NOTICE required. Do not treat Pro as a commercial sublicense. |
| **NLE toward Premiere** | No new trim/LUT/B-roll-gen unless Automate handoff needs it. **In:** clip effect stack (incl. duotone/hatch), wipe/slide/zoom transitions, multi-shape masks (rect/ellipse/roundRect/polygon) — preview + Studio export only; worker FFmpeg unchanged. |
| **P9 scale** | Auth + Postgres + R2 + Gratis/Pro **are in**. Still later: Redis/BullMQ, proxies, RLS, Stripe. |

## Golden rule

> New editor chrome ships only if it improves Automate pack quality, “Abrir en editor”, or Studio-export polish — and the UI must say when worker export will not apply it.

## Shared recursos library

- **Runtime:** Cloudflare R2 bucket `video-studio-recursos` (`LIBRARY_SOURCE=r2`) — not in git.
- **Upload source:** `RESOURCES_ROOT` (`~/Videos/recursos`) via `pnpm sync:recursos`.
- Spec: [recursos-library-design](../superpowers/specs/2026-07-26-recursos-library-design.md).

## Ops

```bash
pnpm doctor:env          # FFmpeg, Whisper, face, music
pnpm smoke:talking-head
pnpm smoke:long-clips
pnpm smoke:mcp           # needs studio + worker + token
```
