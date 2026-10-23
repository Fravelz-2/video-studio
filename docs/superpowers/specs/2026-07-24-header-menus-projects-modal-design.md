# Header menus + projects modal

**Date:** 2026-07-24  
**Status:** Approved (user: infer rest and ship; correct on feedback)

## Problem

Header items (Proyecto, Editar, Ver, Exportar, Ayuda, Cuenta) open centered modals for simple action lists. `/projects` and `/projects/[id]` are full pages that pull the user out of the editor.

## Decisions

1. **Dropdowns** for Editar, Ver, Exportar, Ayuda, Cuenta — anchored under the trigger, Escape/outside click closes, action runs and closes.
2. **Proyecto** stays a small dropdown for rename/save/nuevo + **“Proyectos…”** opens the projects modal.
3. **Projects modal** — full list (same data as old `/projects`): create, open editor (`/edit/[id]`), select row → nested detail view (assets, jobs, export links, “Abrir editor”). Back button returns to list. No separate page.
4. **Routes** — delete `app/projects/**`. `/projects` and `/projects/[id]` resolve via Next `not-found`. Keep `/api/projects` APIs.
5. **404 page** — branded `app/not-found.tsx` with link back to `/` (editor).
6. **TopBar** — remove standalone “Proyectos” link; open modal from Proyecto dropdown or a single “Proyectos” control. Update AutomatePanel / AutomateClient links that pointed at `/projects`.

## Non-goals

- Auth/account real login  
- Deleting projects in v1 of the modal (unless already on the page — it wasn’t)  
- Changing `/edit/[id]` routing  

## UX notes

- Dropdowns: compact rows with optional shortcut hint; no card chrome.  
- Projects dialog: reuse `StudioDialog` (wide). Nested detail is view-state inside the same dialog, not a second overlay.  
- Opening a project navigates to `/edit/[id]` (full page load / client nav is fine).
