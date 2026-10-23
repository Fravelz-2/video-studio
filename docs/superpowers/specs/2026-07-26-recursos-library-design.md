# Shared recursos library (R2-only)

**Date:** 2026-07-26  
**Status:** Implemented (v1) — **R2-only runtime**

## Goal

Expose the shared media bank (SFX / fondos / overlays / pantalla verde) in the editor **Recursos** tab **from Cloudflare R2**, without committing binaries to git. Local `~/Videos/recursos` is only the upload source for `pnpm sync:recursos`.

## Decisions

- **Runtime source:** R2 bucket `video-studio-recursos` (`LIBRARY_SOURCE=r2`).
- **Local disk:** `RESOURCES_ROOT` used solely by sync script to push objects.
- **Import-on-use:** copy into `storage/uploads/` + Prisma `Asset`.
- **No git binaries.** Hybrid local-first browse is out of scope.

## Surfaces

| Piece | Path |
| --- | --- |
| Scan / R2 helpers | `packages/db/src/library.ts` |
| List API | `GET /api/library` |
| Preview stream | `GET /api/library/file?path=` |
| Import | `POST /api/library/import` `{ projectId, relPath }` |
| UI | MediaLibrary tab **Recursos** |
| Sync | `pnpm sync:recursos` |

## Env

`LIBRARY_SOURCE=r2`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`, `R2_ENDPOINT`, optional `RESOURCES_ROOT` for sync.

## Out of scope

Hybrid local-first browse; worker uploads/exports on R2; public CDN.
