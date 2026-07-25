# Audit: code, SEO, accessibility, security

**Date:** 2026-07-24  
**Scope:** WEB-Video-Studio monorepo (`apps/web`, `apps/worker`, `packages/*`)  
**Out of scope:** performance, UX polish, new features  

Assumes the product may be deployed beyond localhost; local-only intent is noted where it changes severity.

## Decisions

- **Deploy posture (2026-07-24):** local-first / trust boundary = host. No Bearer token in this remediation pass. Documented in README. Networked auth deferred to a future `STUDIO_API_TOKEN` phase.

---

## Security

### S1 — Critical: unauthenticated API surface

All `/api/*` routes (`projects`, `assets`, `media`, `jobs`, `exports`, `presets`) have **no auth/authorization**. Anyone who can reach the host can:

- List/create projects and jobs  
- Upload arbitrary files  
- Download any media/export by ID  

**Files:** `apps/web/src/app/api/**/route.ts`  
**Fix:** Gate mutating + sensitive GET behind a shared secret / session (even a single `STUDIO_TOKEN` or HTTP Basic for MVP), or bind listen to localhost and document “local only”. Prefer token middleware + same check on worker if exposed.

### S2 — Critical: path traversal via `jobId` in exports

`exportsDir(jobId)` / `thumbsDir(jobId)` use `path.join(storage, "exports", jobId)` without sanitizing `jobId`.

```text
path.join(storageRoot, "exports", "../../../etc/passwd")
→ escapes storage (verified)
```

**File:** `apps/web/src/app/api/exports/[jobId]/[file]/route.ts`, `packages/db/src/paths.ts`  
**Attack:** Craft `jobId` with `..` segments + allowed filename under a reachable path.  
**Fix:** Reject IDs that are not `[a-zA-Z0-9_-]+` (match `createId` shape); resolve path and assert `resolved.startsWith(storageRoot + sep)`. Remove `absoluteFromStorage(decodeURIComponent(safe))` fallback unless strictly scoped.

### S3 — High: `absoluteFromStorage` trusts absolute paths

If `storagePath` is absolute, it is returned as-is with **no root check**. Media GET will stream any readable file if DB row is poisoned.

**File:** `packages/db/src/paths.ts`, `apps/web/src/app/api/media/[assetId]/route.ts`  
**Fix:** Always resolve under `getStorageRoot()`; reject paths that escape.

### S4 — High: unbounded uploads (DoS)

`POST /api/assets` writes full `arrayBuffer()` with no max size, no MIME allowlist (trusts `file.type` / extension).

**File:** `apps/web/src/app/api/assets/route.ts`  
**Fix:** Cap size (e.g. 500MB configurable); allowlist `video/*`, `audio/*`, `image/*`; normalize extension from allowlist, not client name alone.

### S5 — Medium: no rate limiting

Job creation + upload can exhaust disk/CPU (worker).  

**Fix:** Simple in-memory / edge rate limit per IP on `POST /api/assets` and `POST /api/jobs`.

### S6 — Medium: missing security headers beyond COOP/COEP

`next.config.ts` sets COOP/COEP (good for ffmpeg.wasm). Missing: `Content-Security-Policy`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`.

**Fix:** Add baseline headers; CSP must allow theme boot script or move theme to inline-free approach.

### S7 — Low: CSRF

No cookie session today → CSRF low. When auth cookies land, add SameSite + CSRF for mutating routes.

### S8 — Low: theme `dangerouslySetInnerHTML`

Static string only — not user-controlled. Keep as-is or replace with `next/script` / cookie class.

### Notes (acceptable / lower)

- Prisma parameterized queries → SQL injection risk low.  
- IDs are UUID-derived (24 hex) → hard to enumerate, but listing endpoints remove that protection.  
- `.env` / `.env.local` gitignored.

---

## Accessibility

### A1 — High: dialogs lack focus trap / initial focus / restore

`StudioDialog`, `ShortcutsHelpDialog`, `ProjectsModal`: no focus move into dialog, no Tab cycle trap, no restore to opener.

**Files:** `StudioDialog.tsx`, `ShortcutsHelpDialog.tsx`  
**Fix:** Shared `useDialogA11y` (focus first focusable, trap Tab, restore on close) or Radix Dialog.

### A2 — High: Escape unreliable on dialogs

`StudioDialog` Escape is on backdrop `onKeyDown` but backdrop is not focused. `ShortcutsHelpDialog` has **no Escape handler**.

**Fix:** `window` keydown while open (like dropdowns); wire ShortcutsHelp the same way.

### A3 — Medium: dropdowns incomplete as menus

`StudioDropdown`: `role="menu"` but no ArrowUp/Down/Home/End, no focus on open, trigger not `aria-controls`.

**Files:** `StudioDropdown.tsx`, `HeaderMenus.tsx`  
**Fix:** Roving tabindex + keyboard nav; optional switch to `role="listbox"` if not true menu semantics.

### A4 — Medium: missing landmarks / skip link

`StudioShell` is a `div` tree — no `<main>`, no skip-to-content. Editor is app-like but still benefits from landmarks.

**File:** `StudioShell.tsx`  
**Fix:** `<header>`, `<nav>` (modules), `<main>` wrapping preview+timeline; skip link as first focusable.

### A5 — Medium: icon-only controls

Many buttons use `title` only (e.g. PreviewPlayer transport). Prefer `aria-label` (title is tooltip, not always exposed). Decorative SVGs should default `aria-hidden="true"` in `icons/index.tsx`.

### A6 — Medium: scrubber unlabeled

Preview range input lacks `aria-label` / `aria-valuetext` (timecode).

**File:** `PreviewPlayer.tsx`

### A7 — Low: live regions

Save status / job progress not announced to AT. Add `aria-live="polite"` on status text.

### A8 — Low: contrast

`--muted` (#8b8b96 on dark / #71717a on light) may fail WCAG AA for small text on some backgrounds — verify with contrast tool; bump if needed.

---

## SEO

Context: product is primarily an **editor app**, not a marketing site. SEO goals = sane defaults + don’t look broken when shared/crawled.

### E1 — Medium: thin metadata

Root `metadata` has only `title` + `description`. No `metadataBase`, Open Graph, Twitter card, `robots`, icons metadata.

**File:** `apps/web/src/app/layout.tsx`

### E2 — Medium: no `robots.txt` / sitemap policy

No `app/robots.ts` or `sitemap.ts`. For a private studio, prefer **`Disallow: /`** + `noindex` rather than inviting crawl of `/edit/*`.

### E3 — Low: route-level titles

`/edit/[id]` and `not-found` inherit generic title.  
**Fix:** `generateMetadata` on edit (project name); `not-found` title “404 · Video Studio”.

### E4 — Low: public assets noise

`public/` still has default Next SVGs (`vercel.svg`, etc.) unused for branding. Clean or ignore.

### E5 — Info: `lang="es"` is set — good.

---

## Code quality (notable only)

### C1 — Medium: `project-store.ts` ~750 lines

Hard to reason about races (save vs playhead). Split transport / timeline / UI chrome / persistence.

### C2 — Medium: unchecked `JSON.parse` of timeline/probe

Malformed JSON → 500. Wrap with safe parse + 400.

**Files:** `api/projects/[id]`, `api/assets`, job routes.

### C3 — Medium: upload MIME/extension trust

Client-controlled `file.type` and `path.extname(file.name)` — align with S4.

### C4 — Low: duplicate dialog implementations

`StudioDialog` vs `ShortcutsHelpDialog` — unify for a11y fixes (A1/A2).

### C5 — Low: `StudioShell` without semantic structure

Coupled with A4.

### C6 — Info: React Doctor / eslint already catching setState-in-effect — keep CI green.

---

## Severity summary

| ID | Area | Sev |
| --- | --- | --- |
| S1 | Security | Critical |
| S2 | Security | Critical |
| S3 | Security | High |
| S4 | Security | High |
| S5 | Security | Medium |
| S6 | Security | Medium |
| A1–A2 | A11y | High |
| A3–A6 | A11y | Medium |
| E1–E2 | SEO | Medium |
| C1–C3 | Code | Medium |
