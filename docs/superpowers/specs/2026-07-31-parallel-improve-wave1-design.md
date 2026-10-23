# Parallel improve wave 1 — design

Date: 2026-07-31  
Status: approved — executing

## Goal

Run **10 agents in parallel** to harden Video Studio toward the product north star: automation-first (Talking Head → Short, Long → clips), editor last-mile, and ops — without expanding frozen surfaces.

## Constraints

- Follow [`docs/roadmap/product-focus.md`](../../roadmap/product-focus.md).
- **Freeze:** Prompt→video UI, mockups 3D expansion, NLE-toward-Premiere scope, P9 SaaS.
- **Isolation:** implementers use git worktrees + own branches; auditors are read-only.
- Prefer small, testable diffs; match existing patterns; Spanish UI copy OK; code/docs/commits in English.
- Do not commit secrets (`.env`, tokens, `prisma/storage/dev.db`).

## Mode

**β — Mixed:** 5 audit (read-only) + 5 implement (worktrees).

## Auditors (A1–A5)

| ID | Domain | Deliverable |
| --- | --- | --- |
| A1 | Automate A (Talking Head) | P0/P1/P2 findings: reliability, ASR, errors, TTFPS |
| A2 | Automate C (Long → clips) | P0/P1/P2: review gate, scoring, packs, smokes |
| A3 | Editor last-mile | P0/P1/P2: Automate→editor handoff, captions, re-export |
| A4 | Worker / media / queue | P0/P1/P2: fragile steps, FFmpeg, logging, retries |
| A5 | UX + a11y + DX | P0/P1/P2: Automate home, agent docs, doctor, DX |

Each auditor returns: ranked findings with file paths, severity, and suggested fix size (S/M/L). No code changes.

## Implementers (I1–I5)

| ID | Branch | Scope | Acceptance |
| --- | --- | --- | --- |
| I1 | `improve/talking-head-errors` | Worker A steps + UI error/retry | Clearer step errors + usable retry |
| I2 | `improve/long-clips-review` | Clip review gate + pack downloads | Stronger review gate / pack UX |
| I3 | `improve/editor-handoff` | Abrir en editor `?module=` + Subs/IA | Stable Automate→Edit handoff |
| I4 | `improve/ops-smokes` | Smokes, doctor, scripts | More robust doctor/smokes |
| I5 | `improve/captions-pack` | Caption burn/pack + copy preview | More reliable caption pack |

Each implementer: explore only their domain, implement the highest-impact small fix(es), run relevant checks if feasible, commit on their branch, return summary of files changed + how to verify.

## Integration (orchestrator)

After agents return:

1. Review summaries for conflicts / freeze violations.
2. Merge branches (or cherry-pick) in order I4 → I1 → I2 → I5 → I3 (ops first, handoff last).
3. Run `pnpm ci:check` and relevant smokes.
4. Produce backlog from A1–A5 for wave 2.

## Out of scope

Large refactors, new presets in Automate UI for B, Redis/auth/proxies, generative B-roll AI.
