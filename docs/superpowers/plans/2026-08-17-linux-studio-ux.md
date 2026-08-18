# Linux Studio UX Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Shell honesto (4 módulos), Automate en ≤3 clics, editor lineal usable. Sin compositor ni tema claro.

**Architecture:** Qt Widgets chrome in `apps/linux-studio/src/ui`. Preview stays file-based mpv. Export stays FFmpeg concat of track 0.

**Tech Stack:** Qt 6 C++, libmpv, studio-engine Rust (unchanged ABI except if already present).

## Global Constraints

- Copy of chrome in Spanish; product names (Talking Head) may stay English.
- Do not add `QTranslator` / `.ts` files.
- Do not implement multi-clip compositor or sequence preview.
- Do not add light theme or Geist.
- Work on `feat/linux-native-studio` only.
- One affordance = one behavior; hide unimplemented UI.

---

### Task 1: Spec + visual checklist

**Files:**
- Create: `docs/superpowers/specs/2026-08-17-linux-studio-ux-design.md`
- Create: `docs/superpowers/plans/2026-08-17-linux-studio-ux.md`
- Modify: `docs/stack/linux-native.md` checklist
- Modify: `apps/linux-studio/CHANGELOG.md`

- [x] Write spec and this plan
- [ ] Update linux-native checklist (4 rail items, ES copy, Automate drop)

---

### Task 2: Rail honesty (Phase 0)

**Files:** `apps/linux-studio/src/ui/MainWindow.cpp`, `MainWindow.h`, `InspectorPanel.cpp`

- [ ] Four rail buttons: Auto / Editar / Subs / Captura
- [ ] Stop instantiating Photo, Mock, duplicate Capture on right stack
- [ ] Single Inspector header
- [ ] View menu lists four modules
- [ ] Splitter handleWidth 6; QToolButton focus in theme.qss

---

### Task 3: Timeline P0 (Phase 0)

**Files:** `TimelineWidget.cpp`, `TimelineWidget.h`, `MainWindow.cpp` toolbar

- [ ] `hitTestDetailed` sets outClip on edges
- [ ] Linked trim updates `sourceIn` on pair
- [ ] Empty hint painted after tracks
- [ ] Remove Multi tool/button/shortcut

---

### Task 4: Onboarding (Phase 0)

**Files:** `MainWindow.cpp` `onFirstRun`, `onDoctor`, shortcuts

- [ ] Más tarde does not set `onboarding/done` forever
- [ ] Doctor: Instalar sidecars / Abrir carpeta de datos
- [ ] One cheatsheet; J/K/L labeled as −1s / pause / play
- [ ] Chrome copy ES (Iman, etc.)

---

### Task 5: Automate path (Phase 1)

**Files:** `AutomatePanel.cpp/h`, `JobCardWidget.cpp/h`, `MainWindow.cpp` importPaths/pollProxies

- [ ] Drop → importPaths; auto-select asset by original_name
- [ ] JobCard is sole progress UI; act on card job id
- [ ] pollProxies does not steal preview during review/export lock
- [ ] Whisper banner; language combo; bed checkbox

---

### Task 6: Review + handoff (Phase 1)

- [ ] Review section only for awaiting_review
- [ ] Persist keep checkbox; Entrada/Salida labels
- [ ] Open in editor → Subs module; no auto ZIP explorer

---

### Task 7: Linear editor (Phase 2)

**Files:** Timeline, MediaLibrary, TransportBar, CapturePanel, ExportDialog, CanvasOverlay, StudioSidePanels, MainWindow hotkeys

- [ ] Drag asset to timeline; remove silent onDuration insert
- [ ] QAction shortcuts skip text widgets; V/B sync toolbar
- [ ] Transport file caption; export does not replace work preview
- [ ] Live SRT; capture recording state; mpv errors in empty; canvas handles honest
