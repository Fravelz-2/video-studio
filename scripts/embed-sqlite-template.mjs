#!/usr/bin/env node
/**
 * Regenerates packages/db/src/sqlite-template.ts from packages/db/sqlite-template.db
 * after `prisma db push` against that file.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dbPath = path.join(root, "packages/db/sqlite-template.db");
const outPath = path.join(root, "packages/db/src/sqlite-template.ts");
const b64 = readFileSync(dbPath).toString("base64");
const out = `/** Empty Prisma SQLite schema for Vercel /tmp bootstrap. Generated — do not edit by hand. */\nexport const SQLITE_TEMPLATE_BASE64 =\n  ${JSON.stringify(b64)};\n`;
writeFileSync(outPath, out);
console.log(`Wrote ${outPath} (${b64.length} base64 chars)`);
