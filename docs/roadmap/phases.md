# Roadmap phases

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

Desired AI/automation features backlog (A–D): [desired-automation-features.md](desired-automation-features.md). Preferred order: productize Talking Head → Short, then Long → clips, then Prompt → video.

| Phase | Deliverable | Value |
| --- | --- | --- |
| **P0** | Ideal product docs + ADRs | Shared north star |
| **P1** | pnpm monorepo scaffold: Next+TW, worker stub, core+media packages, react-doctor, `storage/` | Runnable shell |
| **P2** | Upload + probe + silence-cut + export | First real time savings |
| **P3** | Transcribe + SRT + burn-in | Captions |
| **P4** | Vertical 9:16 + thumbnail + Automate polish | Shorts pack (default five) |
| **P5** | Timeline basics: cut/split/trim/tracks/undo | Manual control |
| **P6** | Auto-zoom + music bed + noise reduction | “Looks edited” |
| **P7** | Highlights + multi-export + copywriting | Long → clips |
| **P8** | Color + B-roll AI + advanced multi-track | Near-complete editor — **partial in-repo**: look EQ + overlays/mockups; generative B-roll AI not implemented |
| **P9+** | Proxies, Redis queue | Scale. **Auth + Postgres + Gratis/Pro + R2 are in** (invite/cost caps, not Stripe). |

## Phase exit criteria (selected)

### P0

- [x] Docs tree as specified in plan
- [x] Committed to git

### P1

- [x] `pnpm install && pnpm dev` serves Automate stub
- [x] `pnpm worker` starts and polls (even if no-op)
- [x] `pnpm doctor` runs
- [x] Private GitHub remote exists

### P2

- [x] Upload stores file under `storage/uploads`
- [x] Silence-cut job produces shorter MP4
- [x] Progress visible in UI

### P4

- [x] Default five tasks work as one preset
- [x] Download pack: mp4 + srt + jpg

## Sequencing rule

Do not start Pn+1 UI polish until Pn acceptance criteria pass — except docs may always describe future phases.
