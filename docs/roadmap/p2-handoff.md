# P2 handoff — upload + silence-cut

> **Historical (web stack on `main`).** Do not follow this document on `feat/linux-native-studio`. Native studio: `docs/stack/linux-native.md` and `docs/stack/ux-honesty.md`.

Scaffold (P1) is ready. Implement next:

1. **Prisma** schema for `Asset`, `Project`, `Job`, `JobStep` with SQLite at `storage/dev.db`.
2. **Upload API** `POST /api/assets` → `storage/uploads/{id}/source.*`.
3. **Job API** `POST /api/jobs` with preset `silence-only` or `talking-head-short`.
4. **Worker** poll `status=queued`, run `probe` then `silence-cut` via `buildSilenceCutArgs` / `runCommand` in `@video-studio/media`.
5. **UI** wire dropzone + Process button; poll job progress.

Interfaces: [architecture/interfaces.md](../architecture/interfaces.md).
Default five: [automation/default-five.md](../automation/default-five.md).
