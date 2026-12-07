import { stat } from "node:fs/promises";
import { absoluteFromStorage } from "./paths";

/** Storage-relative file the worker rewrites every few seconds. */
export const WORKER_HEARTBEAT_REL = "tmp/worker-heartbeat.json";

/** A heartbeat older than this means the worker has stopped. */
export const WORKER_HEARTBEAT_STALE_MS = 20_000;

export async function isWorkerOnline(now = Date.now()): Promise<boolean> {
  try {
    const info = await stat(absoluteFromStorage(WORKER_HEARTBEAT_REL));
    return now - info.mtimeMs < WORKER_HEARTBEAT_STALE_MS;
  } catch {
    return false;
  }
}
