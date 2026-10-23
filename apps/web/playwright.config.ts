import { createRequire } from "node:module";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

const monorepoRoot = path.join(__dirname, "../..");
const requireFromRoot = createRequire(path.join(monorepoRoot, "package.json"));
const { config: loadDotenv } = requireFromRoot("dotenv") as typeof import("dotenv");
loadDotenv({ path: path.join(monorepoRoot, ".env") });

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: "list",
  timeout: 120_000,
  use: {
    baseURL: "http://127.0.0.1:3000",
    trace: "off",
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: "pnpm --filter @video-studio/web dev",
    cwd: monorepoRoot,
    url: "http://127.0.0.1:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: {
      ...Object.fromEntries(
        Object.entries(process.env).filter(
          (entry): entry is [string, string] => entry[1] != null,
        ),
      ),
    },
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        deviceScaleFactor: 1,
      },
    },
  ],
});
