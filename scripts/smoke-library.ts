/**
 * Smoke recursos library against R2 (LIBRARY_SOURCE=r2).
 */
import { config } from "dotenv";
import path from "node:path";
import {
  REPO_ROOT,
  getResourcesRoot,
  listLibrary,
  readLibraryFileBuffer,
} from "@video-studio/db";

config({ path: path.join(REPO_ROOT, ".env") });

async function main() {
  const root = getResourcesRoot();
  const list = await listLibrary();
  console.log(
    JSON.stringify(
      {
        root,
        source: list.source,
        categories: list.categories,
        count: list.items.length,
        tip: list.tip,
        sample: list.items.slice(0, 5).map((i) => i.relPath),
      },
      null,
      2,
    ),
  );
  if (list.source !== "r2") {
    console.error("expected source=r2");
    process.exit(1);
  }
  if (!list.items.length) {
    console.error("bucket empty — run pnpm sync:recursos");
    process.exit(1);
  }
  const sample = list.items.find((i) => i.kind === "audio") ?? list.items[0];
  const buf = await readLibraryFileBuffer(sample.relPath);
  console.log(
    JSON.stringify(
      {
        importSmoke: {
          relPath: sample.relPath,
          bytes: buf.buffer.length,
          kind: buf.kind,
          source: buf.source,
        },
      },
      null,
      2,
    ),
  );
  if (buf.source !== "r2") process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
