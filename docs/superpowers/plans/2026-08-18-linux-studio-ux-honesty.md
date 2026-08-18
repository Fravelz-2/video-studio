# Linux Studio UX honesty Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chrome Qt alineado con el engine: dos pistas A/V, Automate honesto, recorte lineal que no rompe el par.

**Architecture:** Qt Widgets en `apps/linux-studio/src/ui`. Preview sigue siendo un archivo mpv. Export concat pista 0. FFI `enqueue_job` gana `skip_bed`. Timeline pinta filas por `track.id` (clips siguen en 0 y 2).

**Tech Stack:** Qt 6 C++, libmpv, studio-engine Rust.

## Global Constraints

- Copy of chrome in Spanish; product names (Talking Head) may stay English.
- Do not add `QTranslator` / `.ts` files.
- Do not implement multi-clip compositor or sequence preview.
- Do not add light theme or Geist.
- Work on `feat/linux-native-studio` only.
- One affordance = one behavior; hide unimplemented UI.

---

### Task 1: Spec

**Files:**
- Create: `docs/superpowers/specs/2026-08-18-linux-studio-ux-honesty.md`
- Create: `docs/superpowers/plans/2026-08-18-linux-studio-ux-honesty.md`

- [x] Write spec and this plan

### Task 2: Chrome = engine

**Files:** TimelineWidget, StudioSidePanels, InspectorPanel, CanvasOverlay, CMakeLists, ProjectsDialog, MainWindow (tracks restore, canvas connect)

- [x] Two visible tracks (ids 0 and 2); paint/hit-test by track id → row
- [x] Canvas only text; transparent if empty
- [x] Inspector without FX/Rot; setTarget loads rect+text
- [x] Photo/Mock off CMake
- [x] Projects: one “Proyecto nuevo” template

### Task 3: Automate

**Files:** JobCardWidget, AutomatePanel, EngineBridge, studio_engine.h, studio-engine `enqueue_job`, MainWindow poll/capture

- [x] JobCard stores jobId
- [x] Queue history without duplicate %
- [x] Review section hidden unless awaiting_review
- [x] skip_bed on enqueue
- [x] lock preview on export / awaiting_review
- [x] Capture auto-select + restore Proyecto tab

### Task 4: Linear editor

**Files:** TimelineWidget applyRazor/ripple, MainWindow eventFilter/onDuration/export, MpvWidget setSubtitleFile

- [x] Ripple shifts both tracks of the pair
- [x] Split re-links halves
- [x] eventFilter returns true; QTextEdit covered
- [x] Placeholder duration patched on durationChanged
- [x] sub-remove then sub-add; empty clears
- [x] Export Sí/No ES + lockPreview

### Task 5: Copy, focus, docs, verify

**Files:** StudioStatusBar, DropZoneWidget, LibraryScanner, IconButton, linux-native.md, CHANGELOG

- [x] ES copy leftovers
- [x] IconButton focus ring
- [x] Docs + `cmake --build build-debug` + `cargo test -p studio-engine`
