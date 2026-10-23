-- Backfill Transcript.ownerId from Project, then enforce NOT NULL + FK.
-- Run against Postgres before or with `pnpm db:push` if existing rows exist.

ALTER TABLE "Transcript" ADD COLUMN IF NOT EXISTS "ownerId" TEXT;

UPDATE "Transcript" AS t
SET "ownerId" = p."ownerId"
FROM "Project" AS p
WHERE t."projectId" = p."id"
  AND (t."ownerId" IS NULL OR t."ownerId" = '');

DELETE FROM "Transcript" WHERE "ownerId" IS NULL;

ALTER TABLE "Transcript" ALTER COLUMN "ownerId" SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Transcript_ownerId_fkey'
  ) THEN
    ALTER TABLE "Transcript"
      ADD CONSTRAINT "Transcript_ownerId_fkey"
      FOREIGN KEY ("ownerId") REFERENCES "User"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "Transcript_ownerId_idx" ON "Transcript"("ownerId");
CREATE INDEX IF NOT EXISTS "Transcript_projectId_idx" ON "Transcript"("projectId");
