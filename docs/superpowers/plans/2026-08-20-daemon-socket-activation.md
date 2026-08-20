# Daemon socket activation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Socket-activate `video-studio-daemon`; exit after 15m idle without active jobs.

**Architecture:** systemd user `.socket` owns `127.0.0.1:9473`; service starts on connection; Rust accepts `LISTEN_FDS` and idle-exits.

**Tech stack:** systemd user units, axum/tokio, studio-daemon + install-user.sh

---

### Task 1: Daemon accepts systemd socket + idle exit

**Files:**
- Modify: `apps/linux-studio/crates/studio-daemon/src/main.rs`
- Modify: `apps/linux-studio/crates/studio-daemon/src/http.rs`
- Modify: `apps/linux-studio/crates/studio-db/src/lib.rs` (+ engine wrapper)
- Create: `apps/linux-studio/crates/studio-daemon/src/listen.rs` (optional)

- [ ] Add `count_active_jobs` (queued|running) on db/engine
- [ ] Touch last-activity on each HTTP request
- [ ] Prefer `LISTEN_FDS` listener; else bind
- [ ] Idle loop (default 900s) → graceful shutdown if no active work
- [ ] `cargo test -p studio-daemon` / `cargo build -p studio-daemon --release`

### Task 2: systemd units + install

**Files:**
- Modify: `apps/linux-studio/scripts/install-user.sh`
- Modify: `apps/linux-studio/docs/n8n-local.md`, `install.md`
- Install live units under `~/.config/systemd/user/`

- [ ] Write `.socket` + socket-activated `.service`
- [ ] enable socket; disable always-on service
- [ ] Verify: no daemon process idle; curl wakes it; process exits after idle (or short test env)
