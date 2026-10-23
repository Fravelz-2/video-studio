# Project Templates Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add immutable project templates with named variables (`url`, `texto`, `logo`, `color`) that clone into editable project instances, fillable via a create form and an in-editor Variables panel.

**Architecture:** New Prisma `Template` model stores a frozen timeline snapshot + variable defs + bindings. `Project` gains `sourceTemplateId` and `variableValuesJson`. Core pure functions scan `{{…}}` placeholders and apply values to bound canvas/clip/look targets. Web API + Spanish UI entry points (Nuevo, Proyectos modal, Guardar como plantilla, Variables panel).

**Tech Stack:** Prisma/SQLite, `@video-studio/core` (Zod + pure TS), Next.js App Router API routes, existing `apiFetch` / `StudioDialog` / Zustand project store.

**Spec:** `docs/superpowers/specs/2026-07-28-project-templates-design.md`

## Global Constraints

- Spanish UI copy; Conventional Commits subjects in English.
- Auth unchanged: Bearer `STUDIO_API_TOKEN` on all `/api/*`.
- Do not break blank `POST /api/projects` or `/edit/[id]` save/load.
- System templates (`origin: "system"`) are never deleted.
- MVP variable keys only: `url` | `texto` | `logo` | `color`.
- No Cursor/AI co-author trailers on commits.
- Tests in core use `node --import tsx --test` (add file to `packages/core/package.json` `test` script).

## File map

| File | Responsibility |
| --- | --- |
| `prisma/schema.prisma` | `Template` model; `Project.sourceTemplateId`, `variableValuesJson` |
| `packages/core/src/templates.ts` | Types, scan placeholders, apply variables, validate values, remap ids on clone |
| `packages/core/src/templates.test.ts` | Unit tests for scan/apply/validate |
| `packages/core/src/schemas.ts` | Zod for API bodies |
| `packages/core/src/index.ts` | Re-exports |
| `apps/web/src/lib/templates/create-from-project.ts` | Snapshot project → Template row |
| `apps/web/src/lib/templates/instantiate.ts` | Template → new Project + assets + apply |
| `apps/web/src/lib/templates/ensure-system.ts` | Seed 1–2 system templates if missing |
| `apps/web/src/app/api/templates/route.ts` | GET list, POST create |
| `apps/web/src/app/api/templates/[id]/route.ts` | GET detail, DELETE |
| `apps/web/src/app/api/projects/from-template/route.ts` | POST instantiate |
| `apps/web/src/app/api/projects/[id]/apply-variables/route.ts` | POST re-apply |
| `apps/web/src/components/editor/TemplatePickerDialog.tsx` | Pick template + values form |
| `apps/web/src/components/editor/SaveTemplateDialog.tsx` | Name + confirm save |
| `apps/web/src/components/editor/VariablesPanel.tsx` | In-editor variable edits |
| `apps/web/src/components/editor/HeaderMenus.tsx` | Nuevo / Guardar como plantilla / Desde plantilla |
| `apps/web/src/components/editor/ProjectsModal.tsx` | Plantillas section |
| `apps/web/src/components/editor/InspectorPanel.tsx` | “Vincular a variable…” (manual bind helpers via store/API on save) |
| `apps/web/src/stores/project-store.ts` | Hold `variableValues`, `templateBindings`, apply action |

---

### Task 1: Core types + scan + apply (TDD)

**Files:**
- Create: `packages/core/src/templates.ts`
- Create: `packages/core/src/templates.test.ts`
- Modify: `packages/core/src/index.ts`
- Modify: `packages/core/package.json` (`test` script — append `src/templates.test.ts`)

**Interfaces:**
- Produces:
  - `TemplateVariableKey`, `TemplateVariable`, `TemplateBinding`, `TemplateVariableValues`, `TemplateBindingTarget`
  - `MVP_TEMPLATE_VARIABLES: TemplateVariable[]`
  - `scanTemplatePlaceholders(project: Project): TemplateBinding[]`
  - `applyTemplateVariables(project: Project, bindings: TemplateBinding[], values: TemplateVariableValues): { project: Project; warnings: string[] }`
  - `validateTemplateVariableValues(values: TemplateVariableValues): { ok: true; values: TemplateVariableValues } | { ok: false; error: string }` (color format only; logo existence is API-side)
  - `substitutePlaceholders(content: string, values: TemplateVariableValues): string`
  - `cloneProjectSnapshot(snapshot: Project, newId: string, newName: string): Project` (new project id + new track/clip/element ids; preserve structure)

- [ ] **Step 1: Write failing tests**

```ts
// packages/core/src/templates.test.ts
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyTemplateVariables,
  scanTemplatePlaceholders,
  substitutePlaceholders,
  validateTemplateVariableValues,
  type TemplateBinding,
} from "./templates";
import type { Project } from "./types";
import { DEFAULT_STUDIO_EXTRAS } from "./studio-extras";

function baseProject(over: Partial<Project> = {}): Project {
  const now = new Date().toISOString();
  return {
    id: "p1",
    name: "T",
    fps: 30,
    width: 1920,
    height: 1080,
    tracks: [],
    assetIds: [],
    markers: [],
    studio: {
      ...DEFAULT_STUDIO_EXTRAS,
      canvasElements: [
        {
          id: "el1",
          type: "text",
          x: 0,
          y: 0,
          width: 400,
          height: 80,
          rotation: 0,
          opacity: 1,
          zIndex: 1,
          content: "Visita {{url}} — {{texto}}",
          fontSize: 48,
          fontFamily: "Inter",
          fontWeight: "bold",
          color: "#ffffff",
        },
      ],
    },
    createdAt: now,
    updatedAt: now,
    ...over,
  };
}

describe("templates", () => {
  it("scans {{url}} and {{texto}} in canvas text", () => {
    const bindings = scanTemplatePlaceholders(baseProject());
    assert.equal(bindings.length, 2);
    assert.ok(bindings.some((b) => b.variableKey === "url"));
    assert.ok(bindings.some((b) => b.variableKey === "texto"));
  });

  it("substitutes placeholders", () => {
    assert.equal(
      substitutePlaceholders("A {{url}} B", { url: "https://x.test" }),
      "A https://x.test B",
    );
  });

  it("applies url/texto to bound text content", () => {
    const bindings: TemplateBinding[] = [
      { variableKey: "url", target: { kind: "canvasTextContent", elementId: "el1" } },
      { variableKey: "texto", target: { kind: "canvasTextContent", elementId: "el1" } },
    ];
    const { project, warnings } = applyTemplateVariables(
      baseProject(),
      bindings,
      { url: "https://a.test", texto: "Hola" },
    );
    assert.equal(warnings.length, 0);
    const el = project.studio!.canvasElements.find((e) => e.id === "el1");
    assert.ok(el && el.type === "text");
    assert.equal(el.content, "Visita https://a.test — Hola");
  });

  it("applies color to canvas text and look background", () => {
    const p = baseProject();
    const bindings: TemplateBinding[] = [
      { variableKey: "color", target: { kind: "canvasTextColor", elementId: "el1" } },
      { variableKey: "color", target: { kind: "lookBackgroundColor" } },
    ];
    const { project } = applyTemplateVariables(p, bindings, { color: "#ff0000" });
    const el = project.studio!.canvasElements.find((e) => e.id === "el1");
    assert.ok(el && el.type === "text");
    assert.equal(el.color, "#ff0000");
    assert.equal(project.studio!.look.backgroundColor, "#ff0000");
  });

  it("skips missing targets with warning", () => {
    const bindings: TemplateBinding[] = [
      { variableKey: "url", target: { kind: "canvasTextContent", elementId: "missing" } },
    ];
    const { warnings } = applyTemplateVariables(baseProject(), bindings, {
      url: "https://x.test",
    });
    assert.equal(warnings.length, 1);
  });

  it("validates color hex", () => {
    assert.equal(validateTemplateVariableValues({ color: "red" }).ok, false);
    assert.equal(validateTemplateVariableValues({ color: "#abc" }).ok, true);
    assert.equal(validateTemplateVariableValues({ color: "#aabbcc" }).ok, true);
  });
});
```

- [ ] **Step 2: Run tests — expect FAIL**

Run: `pnpm --filter @video-studio/core exec node --import tsx --test src/templates.test.ts`  
Expected: FAIL (module not found / exports missing)

- [ ] **Step 3: Implement `packages/core/src/templates.ts`**

Implement:

- `MVP_TEMPLATE_VARIABLES` with Spanish labels: URL, Texto, Logo, Color.
- `PLACEHOLDER_RE = /\{\{(url|texto|logo|color)\}\}/g`
- `scanTemplatePlaceholders`: for each text canvas element, for each unique key found in `content`, push `{ variableKey, target: { kind: "canvasTextContent", elementId } }`.
- `substitutePlaceholders`: replace each `{{key}}` with `values[key] ?? match` (leave token if value absent).
- `applyTemplateVariables`: deep-clone project via `structuredClone` (or JSON round-trip); for each binding where the corresponding value is defined:
  - `canvasTextContent`: find element; if text, set `content = substitutePlaceholders(content, values)` once per element (dedupe by elementId when multiple keys bind same element — apply substitute once with full values).
  - `canvasTextColor` / `canvasSvgColor`: set `.color` when type matches.
  - `lookBackgroundColor`: set `studio.look.backgroundColor`.
  - `clipAssetId`: find track/clip; set `assetId` to `values.logo`; ensure `assetIds` includes logo.
  - Missing target → push warning string in Spanish, e.g. `Elemento el1 no encontrado`.
- `validateTemplateVariableValues`: if `color` present, must match `/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/`; return error `"color inválido"`.
- `cloneProjectSnapshot`: assign `newId`/`newName`; regenerate all `tracks[].id`, `clips[].id`, `canvasElements[].id`, `markers[].id`; remap binding element/track/clip ids via a Map returned alongside OR provide `remapBindings(bindings, idMap)`. Prefer returning `{ project, idMap }` and `remapTemplateBindings(bindings, idMap)`.

Also export:

```ts
export function remapTemplateBindings(
  bindings: TemplateBinding[],
  idMap: Map<string, string>,
): TemplateBinding[];
```

- [ ] **Step 4: Re-run tests — expect PASS**

Run: `pnpm --filter @video-studio/core exec node --import tsx --test src/templates.test.ts`  
Expected: PASS

- [ ] **Step 5: Export + wire package test script**

```ts
// packages/core/src/index.ts — add:
export * from "./templates";
```

Append `src/templates.test.ts` to the `test` script array in `packages/core/package.json`.

- [ ] **Step 6: Commit**

```bash
git add packages/core/src/templates.ts packages/core/src/templates.test.ts packages/core/src/index.ts packages/core/package.json
git commit -F - <<'EOF'
feat(core): add template placeholder scan and variable apply

EOF
```

---

### Task 2: Zod schemas for template APIs

**Files:**
- Modify: `packages/core/src/schemas.ts`
- Modify: `packages/core/src/schemas.test.ts` (add cases)

**Interfaces:**
- Consumes: `TemplateVariableKey` / values shape from Task 1
- Produces:
  - `templateVariableValuesSchema`
  - `createTemplateBodySchema` → `{ projectId: string, name?: string }`
  - `fromTemplateBodySchema` → `{ templateId: string, name?: string, values?: … }`
  - `applyVariablesBodySchema` → `{ values: … }`

- [ ] **Step 1: Add schemas**

```ts
export const templateVariableValuesSchema = z.object({
  url: z.string().optional(),
  texto: z.string().optional(),
  logo: z.string().optional(),
  color: z
    .string()
    .regex(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/)
    .optional(),
});

export const createTemplateBodySchema = z.object({
  projectId: z.string().min(1),
  name: z.string().min(1).max(200).optional(),
});

export const fromTemplateBodySchema = z.object({
  templateId: z.string().min(1),
  name: z.string().min(1).max(200).optional(),
  values: templateVariableValuesSchema.optional(),
});

export const applyVariablesBodySchema = z.object({
  values: templateVariableValuesSchema,
});
```

- [ ] **Step 2: Add schema tests** (valid/invalid color; required ids)

- [ ] **Step 3: Run** `pnpm --filter @video-studio/core test` — expect PASS

- [ ] **Step 4: Commit**

```bash
git add packages/core/src/schemas.ts packages/core/src/schemas.test.ts
git commit -F - <<'EOF'
feat(core): add Zod schemas for template APIs

EOF
```

---

### Task 3: Prisma schema + migrate

**Files:**
- Modify: `prisma/schema.prisma`

- [ ] **Step 1: Extend schema**

```prisma
model Project {
  // ...existing fields...
  sourceTemplateId   String?
  variableValuesJson String   @default("{}")
}

model Template {
  id           String   @id
  name         String
  origin       String   // "system" | "user"
  snapshotJson String
  variablesJson String  @default("[]")
  bindingsJson String   @default("[]")
  assetIdsJson String   @default("[]")
  createdAt    DateTime @default(now())
  updatedAt    DateTime @updatedAt
}
```

- [ ] **Step 2: Push DB**

Run: `pnpm db:push` (or project’s equivalent from README)  
Expected: success, no data loss for existing projects (new columns with defaults).

- [ ] **Step 3: Commit**

```bash
git add prisma/schema.prisma
git commit -F - <<'EOF'
feat(db): add Template model and project template fields

EOF
```

---

### Task 4: Server libs — create template, instantiate, system seed

**Files:**
- Create: `apps/web/src/lib/templates/create-from-project.ts`
- Create: `apps/web/src/lib/templates/instantiate.ts`
- Create: `apps/web/src/lib/templates/ensure-system.ts`
- Create: `apps/web/src/lib/templates/serialize.ts` (safe parse helpers for template JSON fields)

**Interfaces:**
- Consumes: core scan/apply/clone; `prisma`; `createId`; `safeJsonParse`
- Produces:
  - `createTemplateFromProject(projectId: string, name?: string): Promise<TemplateRow>`
  - `instantiateTemplate(opts: { templateId: string; name?: string; values?: TemplateVariableValues }): Promise<{ projectId: string }>`
  - `ensureSystemTemplates(): Promise<void>`
  - On instances, also store `bindingsJson` copy inside `variableValuesJson`? **No** — store bindings only on Template; apply-variables loads Template by `sourceTemplateId`. Additionally persist `bindingsJson` on Project? Spec says instance has values only. If template deleted, apply returns 404. OK.

- [ ] **Step 1: `createTemplateFromProject`**

1. Load project + timelineJson + assets.  
2. Parse timeline to `Project`.  
3. `bindings = scanTemplatePlaceholders(project)` (manual bindings later merged from client body optional — MVP scan-only on save; Inspector bindings sent as optional `bindings` in POST later).  
4. For MVP POST body stay `{ projectId, name? }`; optional `bindings?: TemplateBinding[]` merge: `uniqueBy(target+key, [...scanned, ...manual])`.  
5. Insert Template with `origin: "user"`, `variablesJson: MVP_TEMPLATE_VARIABLES`, `assetIdsJson: project.assetIds`.

- [ ] **Step 2: `instantiateTemplate`**

1. Load Template; parse snapshot/bindings/assetIds.  
2. `cloneProjectSnapshot` → new project ids.  
3. `remapTemplateBindings`.  
4. `applyTemplateVariables` with provided values (default `{}`).  
5. `prisma.project.create` with timelineJson, dims, `sourceTemplateId`, `variableValuesJson`.  
6. `ProjectAsset` rows for each asset id that still exists.  
7. Return new id.

- [ ] **Step 3: `ensureSystemTemplates`**

If no template with `origin: "system"` and name `"Promo URL"`:

- Build minimal `Project` snapshot: one text element `{{url}}` / `{{texto}}`, look background `#111111`, binding color → look + text color.  
- Insert with fixed id e.g. `tpl_system_promo_url` (or `createId` once and upsert by name+origin).

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/lib/templates
git commit -F - <<'EOF'
feat(web): add template create, instantiate, and system seed helpers

EOF
```

---

### Task 5: API routes

**Files:**
- Create: `apps/web/src/app/api/templates/route.ts`
- Create: `apps/web/src/app/api/templates/[id]/route.ts`
- Create: `apps/web/src/app/api/projects/from-template/route.ts`
- Create: `apps/web/src/app/api/projects/[id]/apply-variables/route.ts`

**Interfaces:**
- Consumes: Task 4 helpers + Zod schemas + `enforceMutationRateLimit`

- [ ] **Step 1: `GET/POST /api/templates`**

- GET: `await ensureSystemTemplates()`; list id, name, origin, variables (parsed), updatedAt.  
- POST: rate limit; parse `createTemplateBodySchema` (+ optional bindings array with a small zod); create; return `{ template }`.

- [ ] **Step 2: `GET/DELETE /api/templates/[id]`**

- GET: full detail (include snapshot + bindings).  
- DELETE: if `origin === "system"` → 403 `{ error: "system template" }`; else delete.

- [ ] **Step 3: `POST /api/projects/from-template`**

- Validate body; if `values.logo` set, verify asset exists and `kind === "image"` else 400.  
- Instantiate; return `{ project: { id, name, … } }` same shape spirit as `POST /api/projects`.

- [ ] **Step 4: `POST /api/projects/[id]/apply-variables`**

- Load project; require `sourceTemplateId`; load template; merge values into `variableValuesJson`; apply bindings to timeline; save timelineJson + variableValuesJson; return `{ project, warnings }`.

- [ ] **Step 5: Manual smoke** (with token)

```bash
# list
curl -s -H "Authorization: Bearer $STUDIO_API_TOKEN" http://127.0.0.1:3000/api/templates | head
```

Expected: JSON with at least the system promo template after GET.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/app/api/templates apps/web/src/app/api/projects/from-template apps/web/src/app/api/projects/\[id\]/apply-variables
git commit -F - <<'EOF'
feat(web): expose template CRUD and from-template / apply-variables APIs

EOF
```

---

### Task 6: UI — picker, save dialog, Nuevo / Proyectos entry

**Files:**
- Create: `apps/web/src/components/editor/TemplatePickerDialog.tsx`
- Create: `apps/web/src/components/editor/SaveTemplateDialog.tsx`
- Modify: `apps/web/src/components/editor/HeaderMenus.tsx`
- Modify: `apps/web/src/components/editor/ProjectsModal.tsx`
- Modify: `apps/web/src/components/CreateProjectButton.tsx` (optional: keep as “En blanco” only)

**Interfaces:**
- Consumes: `apiFetch`, `StudioDialog` / `StudioPromptDialog` patterns
- Produces: dialogs that navigate to `/edit/[id]` after instantiate

- [ ] **Step 1: `TemplatePickerDialog`**

- Props: `open`, `onClose`.  
- Fetch `GET /api/templates`.  
- Select template → form fields for variables present in `variables` (always show MVP four; disable logo file picker if no assets — use text input for asset id OR reuse library pick later; MVP: text field “Asset ID del logo” + optional color input + url/texto).  
- Submit → `POST /api/projects/from-template` → `router.push(/edit/id)`.

- [ ] **Step 2: `SaveTemplateDialog`**

- Props: `open`, `onClose`, `projectId`.  
- Name input; POST `/api/templates`; toast/error; close.

- [ ] **Step 3: Wire `HeaderMenus` Proyecto dropdown**

- After “Nuevo proyecto”: add “Desde plantilla…” opening picker.  
- Add “Guardar como plantilla…” when `project` exists → save dialog.

- [ ] **Step 4: `ProjectsModal` Plantillas**

- Toggle or tabs: **Proyectos** | **Plantillas**.  
- Plantillas list: name, origin badge (“Sistema” / “Mía”), Usar → picker preselected / values form, Eliminar for user.

- [ ] **Step 5: Typecheck**

Run: `pnpm --filter web exec tsc --noEmit`  
Expected: clean

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/editor/TemplatePickerDialog.tsx apps/web/src/components/editor/SaveTemplateDialog.tsx apps/web/src/components/editor/HeaderMenus.tsx apps/web/src/components/editor/ProjectsModal.tsx
git commit -F - <<'EOF'
feat(web): add template picker and projects-modal plantillas UI

EOF
```

---

### Task 7: Variables panel + Inspector bind + store

**Files:**
- Create: `apps/web/src/components/editor/VariablesPanel.tsx`
- Modify: `apps/web/src/stores/project-store.ts`
- Modify: `apps/web/src/components/editor/InspectorPanel.tsx` (or Settings side rail — place Variables under Ajustes or a small entry in Inspector when `sourceTemplateId` is set)
- Modify: `apps/web/src/components/EditorClient.tsx` / `StudioShell.tsx` as needed to mount panel
- Modify: project load path so GET project returns `sourceTemplateId` + `variableValues` (extend `apps/web/src/app/api/projects/[id]/route.ts`)

**Interfaces:**
- Store fields: `sourceTemplateId: string | null`, `variableValues: TemplateVariableValues`, `templateBindings: TemplateBinding[] | null`
- Actions: `setVariableValues`, `applyVariablesRemote()` → POST apply-variables then replace timeline in store

- [ ] **Step 1: Extend GET `/api/projects/[id]`** to include `sourceTemplateId` and parsed `variableValues`. If `sourceTemplateId`, also return `templateBindings` from Template (or client fetches `GET /api/templates/[id]`).

- [ ] **Step 2: Hydrate store on project load**

- [ ] **Step 3: `VariablesPanel`**

- Visible when `sourceTemplateId` set.  
- Inputs for url/texto/logo/color.  
- Button “Aplicar” → API + update local project timeline from response.

- [ ] **Step 4: Inspector “Vincular a variable…”**

- When a canvas text/svg or single clip is selected, dropdown of keys.  
- Store pending manual bindings in store `draftBindings`; on “Guardar como plantilla”, POST includes `bindings: [...scanned, ...draftBindings]`.  
- Extend `createTemplateBodySchema` with optional bindings array if not done in Task 2.

- [ ] **Step 5: Typecheck + core tests**

Run:

```bash
pnpm --filter @video-studio/core test
pnpm --filter web exec tsc --noEmit
```

Expected: PASS / clean

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/editor/VariablesPanel.tsx apps/web/src/stores/project-store.ts apps/web/src/components/editor/InspectorPanel.tsx apps/web/src/app/api/projects/\[id\]/route.ts apps/web/src/components/EditorClient.tsx apps/web/src/components/editor/StudioShell.tsx packages/core/src/schemas.ts
git commit -F - <<'EOF'
feat(web): add Variables panel and manual template bindings

EOF
```

---

### Task 8: Docs + agent API note + verify

**Files:**
- Modify: `apps/web/content/agents/api-overview.md` (add templates rows)
- Optional: `docs/README.md` link to spec
- Modify: `README.md` one-liner under Docs if other features are listed

- [ ] **Step 1: Document endpoints in agent API overview**

- [ ] **Step 2: Final verification**

```bash
pnpm --filter @video-studio/core test
pnpm --filter web exec tsc --noEmit
pnpm db:push
```

- [ ] **Step 3: Commit**

```bash
git add apps/web/content/agents/api-overview.md README.md docs/README.md
git commit -F - <<'EOF'
docs: document project template APIs

EOF
```

---

## Spec coverage check

| Spec requirement | Task |
| --- | --- |
| Immutable Template + instance Project | 3, 4 |
| Variables url/texto/logo/color | 1, 2 |
| Scan `{{…}}` + manual bind | 1, 7 |
| Form on create + Variables panel | 6, 7 |
| Nuevo + Proyectos Plantillas | 6 |
| System seed + no delete | 4, 5 |
| APIs listed in spec | 5 |
| Re-apply with orphan skip | 1, 5 |
| Out of scope not implemented | — |

## Placeholder / consistency check

- Types `TemplateBinding` / `TemplateVariableValues` named consistently across tasks.  
- Apply endpoint path: `/api/projects/[id]/apply-variables`.  
- No TBD steps remain.
