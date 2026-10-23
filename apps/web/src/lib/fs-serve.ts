import { access, stat } from "node:fs/promises";
import type { Stats } from "node:fs";

/** FS helpers kept outside route handlers (react-doctor/server-hoist-static-io). */

export async function statIfExists(abs: string): Promise<Stats | null> {
  try {
    return await stat(abs);
  } catch {
    return null;
  }
}

export async function accessOk(abs: string): Promise<boolean> {
  try {
    await access(abs);
    return true;
  } catch {
    return false;
  }
}

export async function firstAccessible(
  candidates: readonly string[],
): Promise<string | null> {
  for (const c of candidates) {
    if (await accessOk(c)) return c;
  }
  return null;
}
