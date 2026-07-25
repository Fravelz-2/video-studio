# Brand assets & metadata (pack B)

**Date:** 2026-07-25  
**Status:** Approved  
**Approach:** Static SVG App Router icons + static OG PNG; hybrid mark (playhead frame + VS)

## Goal

Ship the missing brand surfaces for Video Studio: favicon, Apple touch icon, in-app logo mark, and Open Graph / Twitter preview image, wired into Next.js metadata. Keep the product name and existing accent palette; do not rebrand the UI.

## Context

- Product name: **Video Studio** (unchanged).
- Root `layout.tsx` already has `metadataBase`, title template, description, `robots: noindex`, OG/Twitter text cards — but no `icons` and no OG/Twitter images.
- `app/favicon.ico` is the default Next asset; no custom logo exists.
- Accent: `#a855f7` on dark chrome `#050505` (existing `globals.css`).
- App remains private/editor-first (`robots.ts` disallows `/`); OG still matters for accidental link shares and browser/tab polish.

## Brand mark

Hybrid geometric mark, tool-like (DAW/NLE tone from product vision):

- Rounded square dark plate (`#050505` / near-black).
- Thin timeline/playhead motif in accent (`#a855f7`).
- Monogram **VS** in light foreground (`#f2f2f5`), weight semibold, geometric sans.
- Flat vector only — no glow, gradients-as-decoration, or 3D.
- Must remain legible at 16×16 (favicon): at that size the playhead + plate read first; “VS” may simplify or become secondary strokes if needed.

Wordmark in chrome stays plain text **Video Studio** next to the mark (TopBar). No new display font.

## Deliverable assets

| Asset | Path | Size / format | Role |
| --- | --- | --- | --- |
| App icon (SVG) | `apps/web/src/app/icon.svg` | vector square | Favicon / browser tab via App Router |
| Apple touch | `apps/web/src/app/apple-icon.png` | 180×180 PNG | iOS home screen / Safari |
| UI logo | `apps/web/public/brand/logo.svg` | vector square | TopBar (and reusable elsewhere) |
| OG image | `apps/web/public/brand/og.png` | 1200×630 PNG | Open Graph + Twitter large card |

Optional: replace/remove stale default `favicon.ico` if App Router `icon.svg` fully covers browsers used in v1; prefer letting Next serve `icon.svg` as primary.

### OG composition (1200×630)

- Full-bleed dark background (`#050505`).
- Large mark left or center-left.
- Title: **Video Studio**.
- One short supporting line (Spanish, matches product description tone): e.g. *Editor de vídeo híbrido — timeline y export.*
- No fake UI screenshots, badges, or promo stickers.
- Safe margins ≥64px from edges.

## Metadata wiring

Update `apps/web/src/app/layout.tsx`:

- `icons`: point at App Router icons (and/or explicit paths) for `icon` + `apple`.
- `openGraph.images`: `[{ url: "/brand/og.png", width: 1200, height: 630, alt: "Video Studio" }]`.
- `twitter`: `card: "summary_large_image"`, same image, keep existing title/description.
- Leave `robots` / `metadataBase` / title template as-is.

No sitemap. No change to `robots.ts`.

## UI integration

- **TopBar** (`TopBar.tsx`): mark (`logo.svg`, ~20–24px) + existing “Video Studio” text inside the home `Link`. Mark uses `alt=""` (decorative; link text remains the accessible name) or a single combined accessible label.
- **404 / AutomateClient / StatusBar:** out of scope for pack B (text wordmark already present where needed).

## Creation method

Prefer authored SVG (hand-tuned or vector tool) for `icon.svg` and `logo.svg` so edges stay crisp. Raster `apple-icon.png` and `og.png` derived from the same mark (export or generate-once). Do not depend on runtime `ImageResponse` for v1.

## Out of scope

- Full PWA (`manifest.webmanifest`, service worker, install prompts).
- Marketing landing / hero rebrand.
- Light-theme alternate marks (dark mark is fine on light chrome; optional invert later).
- Changing accent color or product name.
- Route-level `generateMetadata` for `/edit/[id]` (already tracked separately in SEO audit).

## Acceptance

- Browser tab shows custom favicon (not default Next triangle).
- TopBar shows mark + “Video Studio”.
- Sharing `/` (or inspecting meta tags) exposes `og:image` / Twitter large image pointing at `/brand/og.png`.
- Apple touch metadata resolves to 180×180 asset.
- `robots` remains noindex / disallow-all.

## Files (expected touch set)

- `apps/web/src/app/icon.svg` (new)
- `apps/web/src/app/apple-icon.png` (new)
- `apps/web/public/brand/logo.svg` (new)
- `apps/web/public/brand/og.png` (new)
- `apps/web/src/app/layout.tsx` (metadata)
- `apps/web/src/components/editor/TopBar.tsx` (logo in link)
- `apps/web/src/app/favicon.ico` (replace or remove if superseded)
