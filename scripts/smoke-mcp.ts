/**
 * Smoke MCP playbook path (HTTP client used by apps/mcp).
 * Needs: pnpm dev + pnpm worker + STUDIO_API_TOKEN + fixture.
 *
 *   pnpm smoke:mcp
 *
 * Set SMOKE_MCP_SKIP=1 to exit 0 when studio is not up (CI optional).
 */
import { config as loadEnv } from "dotenv";
import { access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { StudioHttpClient } from "../apps/mcp/src/client";
import { runTalkingHead } from "../apps/mcp/src/composites";
import { ensureSmokeFixture, smokeFail, smokePass } from "./lib/smoke-fixture";

const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

loadEnv({ path: path.join(REPO_ROOT, ".env") });

async function main() {
  const token = process.env.STUDIO_API_TOKEN?.trim();
  const baseUrl = (
    process.env.STUDIO_BASE_URL ?? "http://127.0.0.1:3000"
  ).replace(/\/$/, "");
  const skip = process.env.SMOKE_MCP_SKIP === "1";

  if (!token) {
    if (skip) {
      console.log("SMOKE_MCP_SKIP=1 and no STUDIO_API_TOKEN — skip");
      process.exit(0);
    }
    smokeFail("smoke:mcp requires STUDIO_API_TOKEN (or SMOKE_MCP_SKIP=1)");
  }

  try {
    const health = await fetch(`${baseUrl}/api/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!health.ok) {
      if (skip) {
        console.log(`SMOKE_MCP_SKIP=1 — studio ${health.status}`);
        process.exit(0);
      }
      smokeFail(`smoke:mcp studio unreachable (${health.status}) at ${baseUrl}`);
    }
  } catch (err) {
    if (skip) {
      console.log("SMOKE_MCP_SKIP=1 — studio not reachable");
      process.exit(0);
    }
    smokeFail("smoke:mcp studio not reachable", err);
  }

  const fixture = await ensureSmokeFixture(REPO_ROOT);
  await access(fixture);

  const client = new StudioHttpClient({ baseUrl, token: token! });
  const result = await runTalkingHead(client, {
    filePath: fixture,
    bedMusicEnabled: false,
    timeoutMs: 600_000,
    intervalMs: 2_000,
  });

  const status =
    result.job && typeof result.job === "object" && "status" in result.job
      ? (result.job as { status?: string }).status
      : undefined;

  const summary = {
    projectId: result.projectId,
    assetId: result.assetId,
    jobId: result.jobId,
    status,
    artifacts: result.artifacts,
  };
  console.log(JSON.stringify(summary, null, 2));

  if (status !== "completed") {
    smokeFail("smoke:mcp run_talking_head did not complete", summary);
  }
  if (!result.artifacts.some((a) => a === "output.mp4" || a.endsWith(".mp4"))) {
    smokeFail("smoke:mcp missing output artifact", summary);
  }
  smokePass("smoke:mcp (run_talking_head via StudioHttpClient)");
}

main().catch((err) => smokeFail("smoke:mcp crashed", err));
