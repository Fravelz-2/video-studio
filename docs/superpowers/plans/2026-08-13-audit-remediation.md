# Audit remediation implementation plan

> **For agentic workers:** Implement phase-by-phase. Each phase ends with `/auto-commit`. REQUIRED: keep `pnpm test` + typecheck green.

**Goal:** Close the 2026-08-13 full-repo audit without selling Pro, without replacing OpenVid, and without worker FFmpeg parity for clip FX/masks/transitions.

**Posture:**
- Gratis/Pro = programmer invite + cost caps (`pnpm user:set-plan`), not Stripe.
- OpenVid stays (PolyForm NC); NOTICE in phase 1.
- FX/masks/transitions = preview + Studio export only; Automate/worker stays flat + UI warning.

Source canvas: audit 2026-08-13. Cursor plan: `arreglo_auditoría`.

## Phases

0. Framing docs (this commit series start): product-focus, cloud-accounts, README, ADR 0002 superseded by 0004.
1. P0: R2 complete path, cancel/kill FFmpeg, worker exit without FFmpeg, stale-only reclaim, OpenVid NOTICE.
2. P1 security: query token only on media GET, template IDOR, R2 allowlist+sniff, rate limit by userId, block prompt-to-video.
3. P1 honesty: Studio vs Automate warning, relabel Fast, error.tsx, face-aware C + smoke ZIP, canonical docs.
4. P1 Vercel: 501 native FFmpeg on timeline-preview/posters.
5. P2 debt: retry artefacts, silence reencode, queue cap, Zod clip, Transcript.ownerId, worker tests, n8n BASE, store slices.

## Out of scope

Replace OpenVid, worker FX parity, preview=Studio canvas, Redis, RLS, Stripe, timeline virtualization.
