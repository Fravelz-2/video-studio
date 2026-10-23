/**
 * Smoke recursos library against R2 (LIBRARY_SOURCE=r2).
 * Usage: pnpm smoke:library
 */
import { config } from "dotenv";
import path from "node:path";
import {
  REPO_ROOT,
  getResourcesRoot,
  listLibrary,
  readLibraryFileBuffer,
} from "@video-studio/db";
import { smokeFail, smokePass } from "./lib/smoke-fixture";

config({ path: path.join(REPO_ROOT, ".env") });

async function main() {
  const hasR2 =
    Boolean(process.env.R2_ACCOUNT_ID?.trim()) &&
    Boolean(process.env.R2_ACCESS_KEY_ID?.trim()) &&
    Boolean(process.env.R2_SECRET_ACCESS_KEY?.trim());
  if (!hasR2) {
    smokeFail(
      "R2_* missing in .env — set R2_ACCOUNT_ID / R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY, or run `pnpm doctor:env`",
    );
  }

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
    smokeFail(`expected source=r2, got ${list.source}`, list.tip);
  }
  if (!list.items.length) {
    smokeFail("bucket empty — run `pnpm sync:recursos`");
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
  if (buf.source !== "r2") {
    smokeFail(`expected buffer source=r2, got ${buf.source}`);
  }
  smokePass(`smoke:library (${list.items.length} items, read ${sample.relPath})`);
}

main().catch((err) => {
  smokeFail("smoke:library crashed", err);
});
