# Editor UI layout

Ideal **Studio Edit** chrome ( CapCut / Premiere-inspired density, not a marketing dashboard ).

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ Top bar: project name · save state · undo/redo · export · automate      │
├────────────┬─────────────────────────────────────┬───────────────────────┤
│ Media bin  │ Preview (program)                   │ Inspector             │
│ assets,    │ transport · timecode · safe areas   │ clip / effect props   │
│ transcripts│                                     │ caption style         │
│            │                                     ├───────────────────────┤
│            │                                     │ AI panel              │
│            │                                     │ run step / preset     │
├────────────┴─────────────────────────────────────┴───────────────────────┤
│ Toolbar: select · razor · ripple · slip · text · crop · zoom markers     │
├──────────────────────────────────────────────────────────────────────────┤
│ Timeline: tracks · ruler · playhead · snap · magnifier                   │
└──────────────────────────────────────────────────────────────────────────┘
```

## Automate home (`/`)

Single composition:

1. Brand / product name (hero-level).
2. One sentence value prop.
3. Large dropzone + preset picker + Process CTA.
4. Recent jobs list below the fold (not in the first viewport clutter).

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

- All toolbar actions have keyboard shortcuts (see [timeline-spec](timeline-spec.md)).
- Focus rings visible; progress updates announced via `aria-live` for jobs.
