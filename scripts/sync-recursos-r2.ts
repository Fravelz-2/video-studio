/**
 * Sync ~/Videos/recursos (RESOURCES_ROOT) → Cloudflare R2 bucket.
 *
 * Requires R2_* env vars (see .env.example). Does not commit binaries to git.
 *
 * Usage:
 *   pnpm sync:recursos
 *   pnpm sync:recursos -- --prune   # also delete remote keys missing locally
 */
import { config } from "dotenv";
import { syncLocalToR2, REPO_ROOT } from "@video-studio/db";
import path from "node:path";

config({ path: path.join(REPO_ROOT, ".env") });

async function main() {
  const prune = process.argv.includes("--prune");
  const result = await syncLocalToR2({
    prune,
    log: (line) => console.log(line),
  });
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
