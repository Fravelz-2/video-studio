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
  test("capture docs, photo, and automate home variants", async ({ page }) => {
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

    // 3) / — Automate home baseline
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Talking Head/i }),
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Presets", { exact: true })).toBeVisible();
    await settle(page);
    await shot(page, "image4-home");

    // 4) / — Más presets expanded
    await page.getByRole("button", { name: "Más presets" }).click();
    await expect(
      page.getByRole("button", { name: "Solo Talking Head" }),
    ).toBeVisible();
    await settle(page);
    await shot(page, "image5-home-presets");

    // 5) / — secondary preset + ASR select expanded for capture
    await page.getByRole("button", { name: "Podcast → Clips" }).click();
    const asrSelect = page.locator('label:has-text("Idioma ASR") select');
    await asrSelect.selectOption("en");
    await asrSelect.evaluate((el) => {
      const select = el as HTMLSelectElement;
      select.size = select.options.length;
      select.style.height = "auto";
    });
    await asrSelect.scrollIntoViewIfNeeded();
    await settle(page);
    await shot(page, "image6-home-asr");
  });
});
