# ADR 0003 — Automation first

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

## Status

Accepted

## Context

Building a Premiere-class timeline before any export path delays user value by months. The owner's goal is faster personal editing and fewer SaaS subscriptions.

## Decision

Ship **Studio Automate** (presets + pipeline jobs) before deep timeline features. The ideal editor is fully specified in docs; implementation follows [roadmap/phases.md](../roadmap/phases.md). Both surfaces share one `Project` model so automation output opens cleanly in the editor later.

## Consequences

- Early UX is dropzone + presets, not empty NLE chrome.
- Timeline work (P5+) consumes artifacts/mutators already proven in pipelines.
- Docs catalog many tools that code does not yet implement — intentional.
