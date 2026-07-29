# Project templates (immutable snapshot + instances)

**Date:** 2026-07-28  
**Status:** Approved (design)  
**Approach:** Immutable `Template` snapshot + editable `Project` instances with named variables

## Goal

Allow some projects to become reusable **templates**: a frozen timeline (texts, overlays, mockups, media slots) that users instantiate into a new project, filling variables such as `url`, `texto`, `logo`, and `color`. System templates ship with the app; users can also save their own.

## Decisions

| Decision | Choice |
| --- | --- |
| Model | Separate `Template` entity (immutable) vs normal `Project` (instance) |
| Variables (MVP) | `url`, `texto`, `logo`, `color` |
| Binding | Auto-scan `{{url}}` / `{{texto}}` / … in canvas text + manual bind for logo/color/media |
| Fill UX | Form when creating **and** Variables panel in the editor |
| Entry points | **Nuevo** menu + **Proyectos** modal (Plantillas section) |
| System templates | Seed 1–2 read-only templates on boot |
| Re-apply | Changing variable values rewrites only bound targets; orphan bindings are skipped |

## Architecture

```
Proyecto armado → POST /api/templates { projectId } → Template (snapshot + bindings)
Template → POST /api/projects/from-template { templateId, values } → Project instancia
Panel Variables / apply-variables → reescribe solo bindings en la instancia
```

- **Template** never mutates in place. “Edit template” = save a new user template from an instance (or replace via delete+create for user origin only).
- **Instance** is a normal project plus `sourceTemplateId` and `variableValues`.
- Deleting a Template does not delete its instances; instances keep working; re-apply from snapshot is no longer available if the template is gone.

## Data model

### `Template` (Prisma)

| Field | Type | Notes |
| --- | --- | --- |
| `id` | string | `createId()` |
| `name` | string | Display name |
| `origin` | `"system"` \| `"user"` | System = no delete |
| `snapshotJson` | string | Full timeline `Project` JSON (ids inside will be remapped on instantiate) |
| `variablesJson` | string | `TemplateVariable[]` |
| `bindingsJson` | string | `TemplateBinding[]` |
| `assetIdsJson` | string | Asset ids referenced by the snapshot |
| `createdAt` / `updatedAt` | DateTime | |

### `Project` extensions

| Field | Type | Notes |
| --- | --- | --- |
| `sourceTemplateId` | string? | Optional FK-like id (no cascade delete) |
| `variableValuesJson` | string | Default `{}` — `{ url?, texto?, logo?, color? }` |

### Core types (`packages/core`)

```ts
export type TemplateVariableKey = "url" | "texto" | "logo" | "color";

export type TemplateVariableType = "string" | "assetId" | "color";

export interface TemplateVariable {
  key: TemplateVariableKey;
  type: TemplateVariableType;
  label: string; // Spanish UI label
}

export type TemplateBindingTarget =
  | { kind: "canvasTextContent"; elementId: string }
  | { kind: "canvasTextColor"; elementId: string }
  | { kind: "canvasSvgColor"; elementId: string }
  | { kind: "lookBackgroundColor" }
  | { kind: "clipAssetId"; trackId: string; clipId: string };

export interface TemplateBinding {
  variableKey: TemplateVariableKey;
  target: TemplateBindingTarget;
}

export interface TemplateVariableValues {
  url?: string;
  texto?: string;
  logo?: string; // assetId
  color?: string; // #RGB or #RRGGBB
}
```

## Variable semantics

| Key | Type | Updates |
| --- | --- | --- |
| `url` | string | Bound text contents; placeholders `{{url}}` replaced |
| `texto` | string | Same for `{{texto}}` |
| `logo` | assetId (image) | Bound clip `assetId` (must be existing image asset) |
| `color` | `#RGB` / `#RRGGBB` | Bound text/svg color and/or `look.backgroundColor` |

**Scan on save:** find `{{url}}`, `{{texto}}`, `{{logo}}`, `{{color}}` in `studio.canvasElements` text `content`. Each match creates a `canvasTextContent` binding for that key (placeholders stay in the snapshot until apply replaces whole content or substitutes tokens — **MVP: substitute tokens in content**; if content is exactly `{{key}}`, replace entire string).

**Manual bind:** Inspector action “Vincular a variable…” for selected canvas element or selected clip (logo → `clipAssetId`; color → text/svg/look).

**Re-apply:** `applyTemplateVariables(project, bindings, values)` returns a new project; missing targets are skipped; response may include `warnings: string[]`.

## API

Auth: same Bearer `STUDIO_API_TOKEN` as other `/api/*`.

| Method | Path | Behavior |
| --- | --- | --- |
| `GET` | `/api/templates` | List system + user (id, name, origin, variables, updatedAt) |
| `GET` | `/api/templates/[id]` | Detail including bindings + variable defs (snapshot optional / included for edit tooling) |
| `POST` | `/api/templates` | Body `{ projectId, name? }` — snapshot current project, scan + keep existing draft bindings if any; `origin: user` |
| `DELETE` | `/api/templates/[id]` | User only; system → 403 |
| `POST` | `/api/projects/from-template` | `{ templateId, name?, values? }` — clone snapshot, remap ids, link assets, apply values, set `sourceTemplateId` |
| `POST` | `/api/projects/[id]/apply-variables` | `{ values }` — merge into `variableValuesJson`, re-apply bindings from source template if still present; else 404 template / apply stored bindings copy on instance |

**Validation errors (400):** invalid color; `logo` not found or not `kind: image`; unknown template id (404).

## UI

1. **Nuevo** (Proyecto dropdown): “En blanco” (current) + “Desde plantilla…” → picker → values form → open `/edit/[id]`.
2. **Proyectos** modal: tab/section **Plantillas** — list, Usar, Eliminar (user only).
3. **Guardar como plantilla** in Proyecto dropdown (when a project is open).
4. **Variables** panel in editor: show keys present on instance’s template/bindings; edit + apply live (calls apply-variables + updates local store).

Spanish copy throughout.

## System seeds

On first list/boot helper: ensure 1–2 system templates exist (e.g. “Promo URL + logo” with a text element containing `{{url}}` and a placeholder logo clip binding). Seed assets may be minimal placeholders or omit logo binding until user supplies `logo`.

## Out of scope (MVP)

- Formal template versioning / marketplace / multi-user sharing  
- Arbitrary custom variable keys (`texto_2`, …)  
- Auto-sync instances when a new template version appears  
- Prompt-to-video / automation preset coupling  

## Success criteria

- User can save a project as a template and create a new project from it with different `url` / `texto` / `logo` / `color`.  
- Changing variables in the editor updates bound targets without resetting unbound edits.  
- System templates cannot be deleted.  
- `pnpm --filter @video-studio/core test` covers scan + apply; API smoke via existing auth patterns.
