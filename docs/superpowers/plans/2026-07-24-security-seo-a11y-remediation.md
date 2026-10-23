# Remediation plan: security, a11y, SEO, code

> **For agentic workers:** Implement phase-by-phase. Checkboxes track progress.

**Goal:** Close all findings from `docs/superpowers/specs/2026-07-24-security-seo-a11y-code-audit.md` without adding unrelated features.

**Architecture:** Shared path-guard helpers in `@video-studio/db`; optional auth middleware for `/api`; unified dialog primitive for a11y; metadata/robots oriented to a private editor app.

**Tech Stack:** Next.js App Router, Prisma, existing Zustand store.

## Global Constraints

- Spanish UI copy; English Conventional Commits.  
- Do not expand product scope (no full multi-user SaaS unless chosen in Phase 0).  
- Keep `pnpm ci:check` green.  
- Prefer small PRs / commits per phase.

---

## Phase 0 — Decide deploy posture (blocking for S1)

**Choose one:**

| Option | Meaning |
| --- | --- |
| **0A Local-only** | Document bind `127.0.0.1`; no public auth; still fix S2–S4 |
| **0B Shared secret** | `STUDIO_API_TOKEN` (Bearer) on all `/api/*` except health |
| **0C Session auth** | Real login (out of band; larger) |

Default recommendation if deployed beyond LAN: **0B**.

- [x] **Step 0.1** Record choice in audit spec “Decisions” section — **0B (2026-07-25)**
- [x] **Step 0.2** If 0B: add env to `.env.example` + middleware/helper `assertStudioAuth(req)`

---

## Phase 1 — Security hard fixes (S2, S3, S4)

### Task 1.1: Safe path helpers

**Files:** `packages/db/src/paths.ts` (+ export from package index)

- [ ] Add `assertSafeId(id: string)` — `/^[a-zA-Z0-9_-]{8,64}$/`  
- [ ] Add `resolveUnderStorage(...parts): string` — `path.resolve` + ensure prefix `getStorageRoot()` + `path.sep`  
- [ ] Change `absoluteFromStorage` to reject absolute escapes / resolve relative only under root  
- [ ] Unit-test or small node script asserting `../../../etc/passwd` throws  

### Task 1.2: Harden exports + media routes

**Files:**  
- `apps/web/src/app/api/exports/[jobId]/[file]/route.ts`  
- `apps/web/src/app/api/media/[assetId]/route.ts`

- [ ] Validate `jobId` / `assetId` with `assertSafeId`  
- [ ] Allowlist filenames only (`ALLOWED` set); drop absoluteFromStorage fallback  
- [ ] Use `resolveUnderStorage` for final path  

### Task 1.3: Upload limits

**File:** `apps/web/src/app/api/assets/route.ts`

- [ ] Reject if `file.size` > `MAX_UPLOAD_BYTES` (env, default 524288000)  
- [ ] Allowlist MIME prefixes / extensions  
- [ ] Map kind from allowlist, not raw client type alone  

### Task 1.4: Verify

- [ ] `pnpm ci:check`  
- [ ] Manual: request with `jobId=../../../` → 400  

---

## Phase 2 — Security posture (S1, S5, S6)

### Task 2.1: Auth gate (per Phase 0)

- [ ] Middleware or per-route helper on mutating + media/export GET  
- [ ] Client: send `Authorization: Bearer` from env `NEXT_PUBLIC_` **only if** using public anon key pattern — prefer server-only cookie set once, or document local header via reverse proxy  

*If 0A:* skip token; add README “Security” section: local bind only.

### Task 2.2: Rate limits

- [ ] Lightweight limiter on `POST /api/assets`, `POST /api/jobs` (e.g. 20/min/IP)

### Task 2.3: Headers

**File:** `apps/web/next.config.ts`

- [ ] Add `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` baseline  
- [ ] Draft CSP compatible with theme script + COEP (may need `'unsafe-inline'` for theme boot or move theme to cookie)

---

## Phase 3 — Accessibility (A1–A7)

### Task 3.1: Unify dialogs

**Files:** `StudioDialog.tsx`, refactor `ShortcutsHelpDialog.tsx` to use it

- [ ] Focus trap + initial focus + restore  
- [ ] Escape via window listener  
- [ ] `aria-labelledby` pointing at visible `h2` id  

### Task 3.2: Dropdown keyboard

**File:** `StudioDropdown.tsx`

- [ ] Focus first item on open  
- [ ] Arrow keys / Escape / Home / End  
- [ ] `aria-controls` + id on panel  

### Task 3.3: Shell landmarks + labels

**Files:** `StudioShell.tsx`, `PreviewPlayer.tsx`, `icons/index.tsx`, `TopBar.tsx`

- [ ] `<header>` / `<nav>` / `<main>` + skip link  
- [ ] `aria-label` on transport + scrubber (`aria-valuetext` timecode)  
- [ ] Default `aria-hidden` on decorative icons  
- [ ] `aria-live="polite"` on save status  

### Task 3.4: Smoke

- [ ] Keyboard-only: open Proyectos modal, Tab cycle, Esc closes, focus returns  
- [ ] Keyboard: header menus arrow navigation  

---

## Phase 4 — SEO (E1–E4)

### Task 4.1: Metadata

**File:** `apps/web/src/app/layout.tsx`

- [ ] `metadataBase`, OG/Twitter basics, `robots: { index: false, follow: false }` (editor app)  
- [ ] Icons via `app/icon` or metadata.icons  

### Task 4.2: robots

**File:** create `apps/web/src/app/robots.ts` → disallow all (or allow only `/` if public landing appears later)

### Task 4.3: Titles

- [ ] `not-found.tsx` metadata export  
- [ ] `edit/[id]/page.tsx` `generateMetadata` with project name (Prisma) or fallback  

### Task 4.4: Cleanup unused `public/*.svg` defaults if unused  

---

## Phase 5 — Code quality (C1–C4)

### Task 5.1: Safe JSON parse helper

- [ ] `safeJsonParse` in core or web lib; use in API routes → 400 on failure  

### Task 5.2: Split store (optional if time)

- [ ] Extract `transport-slice` / `ui-slice` from `project-store.ts` without behavior change  

### Task 5.3: Deduplicate dialogs (done if 3.1 complete)

---

## Suggested commit sequence

1. `fix(db): harden storage path resolution and id validation`  
2. `fix(web): constrain uploads and export/media routes`  
3. `feat(web): add studio API auth gate` *(or docs-only for 0A)*  
4. `fix(web): dialog focus trap and Escape handling`  
5. `fix(web): dropdown keyboard and shell landmarks`  
6. `chore(web): noindex metadata and robots for editor app`  
7. `refactor(web): safe JSON parse in API routes`  

---

## Done when

- [ ] All Critical/High (S1 decision + S2–S4, A1–A2) closed  
- [ ] Medium items closed or explicitly deferred in audit doc  
- [ ] `pnpm ci:check` passes  
