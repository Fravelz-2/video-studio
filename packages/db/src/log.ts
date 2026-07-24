import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { logsPath } from "./paths";

export async function appendJobLog(
  event: string,
  data: Record<string, unknown>,
): Promise<void> {
  const file = logsPath();
  await mkdir(path.dirname(file), { recursive: true });
  const line = JSON.stringify({ ts: new Date().toISOString(), event, ...data });
  await appendFile(file, `${line}\n`, "utf8");
}
