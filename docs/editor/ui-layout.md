# Editor UI layout

Ideal **Studio Edit** chrome (CapCut / Premiere-inspired density, not a marketing dashboard). Purple accent dark theme.

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ Top bar: Video Studio · menus · project name · autosave · undo/redo · Export │
├────┬───────────┬─────────────────────────────────────┬───────────────────┤
│Mod │ Module    │ Preview (program)                   │ Inspector         │
│nav │ panel     │ transport · timecode · 16:9         │ Video/Audio/Color │
│    │ Biblioteca│                                     │ Transform / Crop  │
│    │ or catalog│                                     │                   │
├────┴───────────┴─────────────────────────────────────┴───────────────────┤
│ Timeline toolbar: undo · redo · cut · delete · split · marker · zoom     │
├──────────────────────────────────────────────────────────────────────────┤
│ Timeline: track headers (eye/lock) · ruler · playhead · clips            │
├──────────────────────────────────────────────────────────────────────────┤
│ Status: version · project specs · storage used                           │
└──────────────────────────────────────────────────────────────────────────┘
```

## Module rail

Medios (Biblioteca + Grabar) · IA (presets / automate) · Texto · Transiciones (stub) · Efectos (zoom) · Filtros (fondos/look) · Elementos · Audio · Títulos · Ajustes (mockups 2D/3D + export cliente).

OpenVid assets viven en `/openvid/*` (PolyForm Noncommercial).

## Automate home (`/`)

`/` opens the **Studio Edit** CapCut chrome on the **most recently updated** project (creates one only if the DB is empty). **Nuevo** (TopBar) creates a draft and opens `/edit/[id]`. **Proyectos** opens an in-editor modal (list + nested detail). Upload lives in **Biblioteca**; presets and job progress live in **IA**. Exportar opens Ajustes (export).

Legacy linear upload+preset page is replaced by this shell.

## Routes (ideal)

| Route | Surface |
| --- | --- |
| `/` | Resume latest project → editor |
| `/edit/[id]` | Timeline editor |
| `/projects`, `/projects/[id]` | **404** (use Proyectos modal) |

## Responsive

- Edit UI targets desktop (≥1280px). Show a clear “desktop recommended” state on small screens.
- Automate home must work on laptop and tablet.

## Accessibility

- Toolbar actions have keyboard shortcuts via `hotkeys-js` (see [timeline-spec](timeline-spec.md)); help dialog in editor (`?` / Ayuda).
- Focus rings visible; progress updates announced via `aria-live` for jobs.
- Shortcuts are ignored while typing in `INPUT` / `TEXTAREA` / `SELECT` / dialogs.
