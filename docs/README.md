# Video Studio — Documentation

Internal product and engineering docs for **Video Studio**.

**Esta rama** entrega el studio nativo Linux (`apps/linux-studio/`). Empieza por [stack/linux-native.md](stack/linux-native.md). El stack web (Next.js, worker, MCP) vive en `main`; varios documentos de abajo describen ese producto histórico y no aplican al binario Qt.

## How to read this

1. Native Linux: [stack/linux-native.md](stack/linux-native.md) + [codebase/structure.md](codebase/structure.md).
2. Product intent: [vision/product-vision.md](vision/product-vision.md).
3. Editor / Automate (contrato de features): [editor/tools-catalog.md](editor/tools-catalog.md), [automation/presets.md](automation/presets.md).
4. ADRs: [adr/](adr/) — varios asumen el stack web; gana [linux-native.md](stack/linux-native.md) en esta rama.

## Index

| Area | Docs |
| --- | --- |
| Vision | [product-vision](vision/product-vision.md), [user-journeys](vision/user-journeys.md), [success-metrics](vision/success-metrics.md) |
| Architecture | [overview](architecture/overview.md), [hybrid-render](architecture/hybrid-render.md), [data-model](architecture/data-model.md), [interfaces](architecture/interfaces.md) |
| Stack | **[linux-native](stack/linux-native.md)** (esta rama), [tech-stack](stack/tech-stack.md) (web / `main`), [local-dev](stack/local-dev.md) |
| Editor | [ui-layout](editor/ui-layout.md), [tools-catalog](editor/tools-catalog.md), [timeline-spec](editor/timeline-spec.md) |
| Automation | [presets](automation/presets.md), [pipeline-engine](automation/pipeline-engine.md), [default-five](automation/default-five.md) |
| Superpowers | [specs](superpowers/specs/), [plans](superpowers/plans/) — A/C/B automate specs dated 2026-07-25; project templates [spec](superpowers/specs/2026-07-28-project-templates-design.md) / [plan](superpowers/plans/2026-07-28-project-templates.md) |
| AI | [capabilities](ai/capabilities.md), [providers](ai/providers.md), [prompts-and-schemas](ai/prompts-and-schemas.md) |
| Agents (HTTP + MCP) | Histórico del stack web en `main` — [`ops/mcp.md`](ops/mcp.md) |
| Codebase | [structure](codebase/structure.md), [conventions](codebase/conventions.md) |
| Roadmap | [phases](roadmap/phases.md), [product-focus](roadmap/product-focus.md), [desired-automation-features](roadmap/desired-automation-features.md), [p2-handoff](roadmap/p2-handoff.md) |
| ADRs | [0001](adr/0001-hybrid-architecture.md), [0002](adr/0002-sqlite-job-queue.md), [0003](adr/0003-automation-first.md), [0004](adr/0004-cloud-postgres-auth-r2.md) |
| Ops | [n8n maestros](ops/n8n-maestros-stack.md), [MCP](ops/mcp.md), [cloud accounts](ops/cloud-accounts.md) |

## Product surfaces (ideal end state)

1. **Studio Automate** — drag video, pick preset, process, download.
2. **Studio Edit** — multi-track timeline sharing the same `Project` model.
3. **Studio AI** — pipelines and agents that mutate the project and enqueue renders.

## Rule of thumb

En esta rama el binario Qt no llama a FFmpeg en el hilo UI: el engine Rust y los sidecars Python hacen el trabajo pesado. Ver [linux-native.md](stack/linux-native.md).
