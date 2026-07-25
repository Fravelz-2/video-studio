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

`/` opens the **Studio Edit** CapCut chrome on the **most recently updated** project (creates one only if the DB is empty). **Nuevo** (TopBar and `/projects`) creates a draft and opens `/edit/[id]`. Upload lives in **Biblioteca**; presets and job progress live in **IA**. Exportar opens Ajustes (export).

Legacy linear upload+preset page is replaced by this shell.

## Routes (ideal)

| Route | Surface |
| --- | --- |
| `/` | Automate |
| `/projects` | Project list |
| `/projects/[id]` | Project hub (artifacts + open editor) |
| `/edit/[id]` | Timeline editor |
| `/jobs/[id]` | Job detail / logs |

## Responsive

- Edit UI targets desktop (≥1280px). Show a clear “desktop recommended” state on small screens.
- Automate home must work on laptop and tablet.

## Accessibility

- Toolbar actions have keyboard shortcuts via `hotkeys-js` (see [timeline-spec](timeline-spec.md)); help dialog in editor (`?` / Ayuda).
- Focus rings visible; progress updates announced via `aria-live` for jobs.
- Shortcuts are ignored while typing in `INPUT` / `TEXTAREA` / `SELECT` / dialogs.
