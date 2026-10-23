# Wave 1 — Consolidated audit backlog

Date: 2026-07-31  
Sources: A1–A5

## Consensus P0

**Automate UI deleted** (`2315605`): no dropzone, progress, retry, review gate, pack CTAs, or Abrir en editor. APIs/worker/smokes remain. Docs still claim Automate-first home.

→ Branch: `improve/restore-automate-ui` (wave 1b) — restore slim IA module + review gate + pack + handoff. Do **not** restore Prompt→video.

## Implementer status

| ID | Branch | Status | Notes |
| --- | --- | --- | --- |
| I5 | `improve/captions-pack` @ `5c3b2e9` | merged | |
| I3 | `improve/editor-handoff` @ `9966d02` | merged | AutomatePanel restored |
| I4 | `improve/ops-smokes` @ `ca2307b` | merged | |
| I1 | `improve/talking-head-errors` @ `d3adbc3` | merged | |
| I2 | `improve/long-clips-review` @ `8f414b9` | merged | |

**Integrate branch:** `integrate/wave1-2026-07-31` — all five merged; lint+build green (PreviewPlayer warnings pre-existing).

## Cross-cutting bugs (implement now / integrate)

| Bug | Owner | Size | Refs | Status |
| --- | --- | --- | --- | --- |
| `burn-captions` uses `youtube-1080` after 9:16 fit | I5 | S | A1 | **FIXED** `5c3b2e9` |
| Step retry clears `resultJson` / artifacts | I1 | S | A1, A4 | pending |
| ProjectsModal `final.mp4` → `output.mp4` + SRT | I5 + I3 | S | A3 | **shipped** (both branches; merge carefully) |
| Worker starts without FFmpeg (warn only) | I4 | S | A4 | pending |
| Cancel/timeout/kill missing (queue hang) | wave 2 | M | A4 | deferred |
| Automate UI missing | I3 | L | A5 | **restored** on `improve/editor-handoff` |

## C path (I2)

| Item | Size |
| --- | --- |
| Harden smoke:long-clips (gate→resume + ZIP) | M |
| Face-aware clip-batch vertical | S |
| Resume `end > start` validation | S |

## Docs / DX

| Item | Size | Refs |
| --- | --- | --- |
| Mark Automate UI as regressed in roadmap | S | A1,A2,A5 |
| `doctor:env` load root `.env` + token tips | S | A5 |
| Playbook C + export `clip-N.*` docs | S–M | A2,A5 |

## Integration order (unchanged)

I4 → I1 → I2 → I5 → I3, then spawn restore-automate-ui.
