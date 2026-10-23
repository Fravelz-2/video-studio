import fs from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const OUT_DIR = path.join(__dirname, "../screenshots");

async function settle(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.addStyleTag({
    content: `
      nextjs-portal,
      [data-next-badge],
      [data-nextjs-dev-tools-button],
      #__next-build-watcher {
        display: none !important;
        visibility: hidden !important;
      }
    `,
  }).catch(() => undefined);
  await page.waitForTimeout(400);
}

async function shot(page: Page, name: string, fullPage = false) {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const file = path.join(OUT_DIR, `${name}.png`);
  await page.screenshot({ path: file, fullPage, animations: "disabled" });
  return file;
}

test.describe("portfolio screenshots", () => {
  test("capture docs, photo, and empty editor home", async ({ page }) => {
    // 1) /docs
    await page.goto("/docs");
    await expect(page.getByRole("heading").first()).toBeVisible({
      timeout: 30_000,
    });
    await settle(page);
    await shot(page, "image2-docs", true);

    // 2) /photo — side panels visible at 1440
    await page.goto("/photo");
    await expect(page.getByText("Still Studio")).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByRole("heading", { name: "Origen" })).toBeVisible();
    // Select a non-default ratio so the panel looks active
    await page.getByRole("button", { name: /Shorts \/ TikTok/i }).click();
    await settle(page);
    await shot(page, "image3-photo");

    // 3) / — empty editor shell
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Video Studio" })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByLabel("Módulos")).toBeVisible();
    await settle(page);
    await shot(page, "image4-home");

    // 4) / — medios catalog open
    await page.getByRole("button", { name: "Medios" }).click();
    await expect(page.getByLabel("Catálogo")).toBeVisible();
    await settle(page);
    await shot(page, "image5-home-medios");

    // 5) / — projects modal
    await page.getByRole("menuitem", { name: /^Proyecto$/i }).click();
    await page.getByRole("menuitem", { name: /Proyectos/i }).click();
    await expect(page.getByText(/Proyectos/i).first()).toBeVisible();
    await settle(page);
    await shot(page, "image6-home-projects");
  });
});
