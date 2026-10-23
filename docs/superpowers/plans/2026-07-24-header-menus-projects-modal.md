# Header menus + projects modal — Implementation Plan

> **For agentic workers:** Implement task-by-task. Steps use checkbox syntax.

**Goal:** Replace header action modals with dropdowns; move project list/detail into a nested modal; 404 for `/projects*`; add branded not-found page.

**Architecture:** Client `StudioDropdown` anchored to TopBar triggers; `ProjectsModal` fetches `GET /api/projects` and `GET /api/projects/[id]` with list↔detail view state; delete App Router pages under `projects/`.

**Tech Stack:** Next.js App Router, React client components, existing `StudioDialog` / store patterns.

## Global Constraints

- Spanish UI copy; Conventional Commits in English.
- Do not break `/api/projects` or `/edit/[id]`.
- No Cursor co-author trailers on commits.

---

### Task 1: StudioDropdown primitive

**Files:** create `apps/web/src/components/editor/StudioDropdown.tsx`

- Portal or absolute panel under trigger; Escape + outside click; `aria-haspopup="menu"`.
- Export `DropdownItem` (label, hint?, danger?, onClick).

### Task 2: Rewire HeaderMenuDialogs → dropdowns + projects entry

**Files:** `HeaderMenuDialogs.tsx`, `TopBar.tsx`

- Editar/Ver/Exportar/Ayuda/Cuenta as dropdowns.
- Proyecto dropdown: rename, save, nuevo, “Proyectos…” → open projects modal state.
- Remove “Proyectos” Link from TopBar; wire modal open.

### Task 3: ProjectsModal (list + nested detail)

**Files:** create `apps/web/src/components/editor/ProjectsModal.tsx`

- List via `GET /api/projects`; CreateProjectButton; click row → detail via `GET /api/projects/[id]`.
- Detail: name, id, assets, jobs+export links, Abrir editor → `/edit/[id]`, back to list.

### Task 4: 404 + remove project pages + fix links

**Files:**
- delete `apps/web/src/app/projects/**`
- create `apps/web/src/app/not-found.tsx`
- update `AutomatePanel.tsx`, `AutomateClient.tsx` (and any other `/projects` hrefs) to open modal or `/` / `/edit/...` as appropriate

### Task 5: Verify

- `pnpm --filter web exec tsc --noEmit`
- Manual: dropdowns, projects modal nest, `/projects` → 404
