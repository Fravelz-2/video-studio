import path from "node:path";
import { fileURLToPath } from "node:url";
import { config as loadEnv } from "dotenv";

const here = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(here, "../../..");

export function loadStudioEnv(): void {
  loadEnv({ path: path.join(REPO_ROOT, ".env"), quiet: true });
}

export type StudioConfig = {
  baseUrl: string;
  token: string;
};

export function loadStudioConfig(
  env: NodeJS.Dict<string> = process.env,
): StudioConfig {
  const token = env.STUDIO_API_TOKEN?.trim();
  if (!token) {
    throw new Error("STUDIO_API_TOKEN is required");
  }
  const baseUrl = (env.STUDIO_BASE_URL?.trim() || "http://127.0.0.1:3000").replace(
    /\/$/,
    "",
  );
  return { baseUrl, token };
}
