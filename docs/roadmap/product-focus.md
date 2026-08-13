# Product focus (post-audit 2026-07-26)

Freeze surface; harden Automate. Derived from the functionality audit.

## Invest (in order)

1. **A — Talking Head → Short** — reliability, ASR readiness, pack quality, TTFPS in `storage/logs/jobs.jsonl`, clear step errors + retry.
2. **C — Long / Podcast → clips** — review gate, scoring, clip packs; validate with `pnpm smoke:long-clips` and real uploads.
3. **Editor last-mile** — open Automate result into Subs/IA (`?module=`), edit cues, re-export. New editor work only if it improves the pack path.
4. **Ops** — `pnpm doctor:env`, smoke scripts, worker on PATH.

## Freeze (do not productize now)

| Area | Rule |
| --- | --- |
| **B — Prompt → video** | Keep hidden from Automate UI and `/api/presets`. Synthetic TTS/visuals only. Revisit after A/C stay green. |
| **Mockups 3D / OpenVid chrome** | Available but satellite; no feature expansion. Noncommercial license friction. |
| **NLE toward Premiere** | No new trim/LUT/B-roll-gen scope unless Automate handoff needs it. **Exception (2026-08-13):** clip effect stack, wipe/slide/zoom transitions, and geometric masks shipped for editor visual polish (preview + Studio export only; worker FFmpeg unchanged). |
| **P9 SaaS** | Proxies, Redis, multi-user auth — out of v1. |

## Golden rule

> New editor chrome ships only if it improves Automate pack quality or “Abrir en editor”.

## Shared recursos library

- **Runtime:** Cloudflare R2 bucket `video-studio-recursos` (`LIBRARY_SOURCE=r2`) — not in git.
- **Upload source:** `RESOURCES_ROOT` (`~/Videos/recursos`) via `pnpm sync:recursos`.
- Spec: [recursos-library-design](../superpowers/specs/2026-07-26-recursos-library-design.md).

## Smokes

```bash
pnpm smoke:talking-head          # A hermetic
SMOKE_ASR=1 pnpm smoke:talking-head:asr
pnpm smoke:long-clips            # C hermetic
```
