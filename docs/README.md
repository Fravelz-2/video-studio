# Video Studio — Documentation

Internal product and engineering docs for **Video Studio**: a hybrid web video editor with automation-first UX (upload → preset → export) and a progressive multi-track timeline.

## How to read this

1. Start with [vision/product-vision.md](vision/product-vision.md) — what we are building and why.
2. Skim [roadmap/phases.md](roadmap/phases.md) — what ships when.
3. Read [architecture/overview.md](architecture/overview.md) + [architecture/interfaces.md](architecture/interfaces.md) before writing code.
4. Use [editor/tools-catalog.md](editor/tools-catalog.md) and [automation/presets.md](automation/presets.md) as the source of truth for features.
5. Check [adr/](adr/) when a decision feels contested — ADRs win over tribal knowledge. ADR [0002](adr/0002-sqlite-job-queue.md) is the SQLite engine; [0004](adr/0004-cloud-postgres-auth-r2.md) (Neon/cloud) is **superseded**

## Index

| Area | Docs |
| --- | --- |
| Vision | [product-vision](vision/product-vision.md), [user-journeys](vision/user-journeys.md), [success-metrics](vision/success-metrics.md) |
| Architecture | [overview](architecture/overview.md), [hybrid-render](architecture/hybrid-render.md), [data-model](architecture/data-model.md), [interfaces](architecture/interfaces.md) |
| Stack | [tech-stack](stack/tech-stack.md), [local-dev](stack/local-dev.md) |
| Editor | [ui-layout](editor/ui-layout.md), [tools-catalog](editor/tools-catalog.md), [timeline-spec](editor/timeline-spec.md) |
| Automation | [presets](automation/presets.md), [pipeline-engine](automation/pipeline-engine.md), [default-five](automation/default-five.md) |
| Superpowers | [specs](superpowers/specs/), [plans](superpowers/plans/) — A/C/B automate specs dated 2026-07-25; project templates [spec](superpowers/specs/2026-07-28-project-templates-design.md) / [plan](superpowers/plans/2026-07-28-project-templates.md) |
| AI | [capabilities](ai/capabilities.md), [providers](ai/providers.md), [prompts-and-schemas](ai/prompts-and-schemas.md) |
| Agents (HTTP + MCP) | Served at `/docs` — source [`apps/web/content/agents/`](../apps/web/content/agents/), entry [`llms.txt`](../apps/web/public/llms.txt); MCP ops [`ops/mcp.md`](ops/mcp.md) |
| Codebase | [structure](codebase/structure.md), [conventions](codebase/conventions.md) |
| Roadmap | [phases](roadmap/phases.md), [product-focus](roadmap/product-focus.md), [desired-automation-features](roadmap/desired-automation-features.md), [p2-handoff](roadmap/p2-handoff.md) |
| ADRs | [0001](adr/0001-hybrid-architecture.md), [0002](adr/0002-sqlite-job-queue.md), [0003](adr/0003-automation-first.md), [0004](adr/0004-cloud-postgres-auth-r2.md) |
| Ops | [n8n maestros](ops/n8n-maestros-stack.md), [MCP](ops/mcp.md), [cloud accounts](ops/cloud-accounts.md) |

## Product surfaces (ideal end state)

1. **Studio Automate** — drag video, pick preset, process, download.
2. **Studio Edit** — multi-track timeline sharing the same `Project` model.
3. **Studio AI** — pipelines and agents that mutate the project and enqueue renders.

## Rule of thumb

The browser never shells out to FFmpeg. UI and worker communicate only through the typed contracts in `packages/core` (documented in [interfaces.md](architecture/interfaces.md)).
