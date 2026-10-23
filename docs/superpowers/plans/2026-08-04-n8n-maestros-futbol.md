# n8n — Maestros del Fútbol Implementation Plan

> **For agentic workers:** Use superpowers:executing-plans or subagent-driven-development.

**Goal:** Workflow n8n local que crea un proyecto persistente con plantilla `tpl_user_maestros_day4`.

**Architecture:** Studio+worker always-on; n8n llama HTTP/`scripts/n8n-maestros-smoke.sh`. MVP = 1 clip → from-template. Multi-clip = `batch-maestros-from-folder.ts`.

**Tech Stack:** n8n, Video Studio API, SQLite/`storage/`.

See `docs/ops/n8n-maestros-stack.md` and `/docs/playbook/maestros`.
