# Editor UI layout

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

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

IA · Subs · Medios · Audio · Elementos · Fondos · Mockups · Ajustes. Transiciones y efectos viven en el Inspector (clip), no como módulos del rail.

OpenVid assets viven en `/openvid/*` (PolyForm Noncommercial).

## Automate home (`/`)

`/` opens the Studio shell in **homeMode**: module **IA** with dropzone + Talking Head presets (CTA **Procesar**). After upload/persist, navigation goes to `/edit/[id]?module=…`. Full NLE chrome is always available via the module rail (**Medios**, **Subs**, …). **Proyectos** opens an in-editor modal. Cloud uploads use `sign` → PUT R2 → `complete` when `MEDIA_BACKEND=r2`.

Legacy “Automate-only page without Studio chrome” is gone; automation-first is the default module on `/`, not a separate route.

## Routes (ideal)

| Route | Surface |
| --- | --- |
| `/` | Draft Studio — Automate-first (`homeMode` / módulo IA) |
| `/edit/[id]` | Timeline editor |
| `/projects`, `/projects/[id]` | **404** (use Proyectos modal) |

## Responsive

- **Desktop (`lg` / ≥1024px):** CapCut-style chrome — module rail, catalog, preview, inspector, timeline, status bar.
- **Compact (`<lg`):** Mobile layout — preview + collapsible timeline, bottom module bar, catalog/inspector as full-screen sheets. Header menus via overflow (`⋯`). Touch targets ≥44px on primary controls.
- Photo (`/photo`): tabbed Origen / Lienzo / Ajustes under `lg`; three-column grid on `lg+`.

## Accessibility

- Toolbar actions have keyboard shortcuts via `hotkeys-js` (see [timeline-spec](timeline-spec.md)); help dialog in editor (`?` / Ayuda).
- Focus rings visible; progress updates announced via `aria-live` for jobs.
- Shortcuts are ignored while typing in `INPUT` / `TEXTAREA` / `SELECT` / dialogs.
