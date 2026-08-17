import { expect, test } from "@playwright/test";

async function dismissNextOverlay(page: import("@playwright/test").Page) {
  await page.evaluate(() => {
    document.querySelector("nextjs-portal")?.remove();
  });
}

test.describe("responsive editor shell", () => {
  test("móvil 390: navegación inferior, menú, sin banner desktop", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await dismissNextOverlay(page);
    const modules = page.getByLabel("Módulos");
    await expect(modules).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel("Abrir menú principal")).toBeVisible();
    await expect(page.getByText("Escritorio recomendado")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Exportar" })).toBeVisible();
    await expect(page.getByLabel("Ocultar timeline")).toBeVisible();

    await modules.getByRole("button", { name: "Medios" }).click({ force: true });
    await expect(page.getByRole("dialog", { name: "Medios" })).toBeVisible();
    await page.getByLabel("Cerrar catálogo").click({ force: true });
    await expect(page.getByRole("dialog", { name: "Medios" })).toHaveCount(0);

    await page
      .getByLabel("Abrir inspector de propiedades")
      .click({ force: true });
    await expect(page.getByRole("dialog", { name: "Inspector" })).toBeVisible();
  });

  test("tablet 768: layout compacto con sheets", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto("/");
    await dismissNextOverlay(page);
    const modules = page.getByLabel("Módulos");
    await expect(modules).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel("Abrir menú principal")).toBeVisible();
    await modules.getByRole("button", { name: "IA" }).click({ force: true });
    await expect(page.getByRole("dialog", { name: "IA" })).toBeVisible();
  });

  test("desktop 1440: menubar a ras, Ver con pantalla completa", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/");
    await dismissNextOverlay(page);
    await expect(page.getByLabel("Módulos")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByLabel("Abrir menú principal")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Exportar" })).toBeVisible();
    await expect(
      page.getByRole("contentinfo", { name: "Estado del estudio" }),
    ).toBeVisible();
    await expect(
      page.getByRole("complementary", { name: "Catálogo" }),
    ).toBeVisible();
    await expect(
      page.getByRole("complementary", { name: "Inspector" }),
    ).toBeVisible();

    const menubar = page.getByRole("menubar", { name: "Menú principal" });
    await expect(menubar).toBeVisible();
    const nav = page.getByLabel("Módulos");
    const sizes = await nav.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(sizes.scrollWidth).toBeLessThanOrEqual(sizes.clientWidth + 1);

    await page.getByRole("menuitem", { name: "Proyecto" }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Guardar" })).toBeVisible();

    await page.keyboard.press("Escape");
    await page.getByRole("menuitem", { name: "Ver" }).click();
    await expect(
      page.getByRole("menuitem", { name: "Automatizar" }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Inspector" }),
    ).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Paneles" })).toBeVisible();
    await expect(
      page.getByRole("menuitem", { name: "Pantalla completa" }),
    ).toBeVisible();
  });

  test("móvil 390: menú inferior abre flyout hacia arriba", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await dismissNextOverlay(page);
    await expect(page.getByLabel("Abrir menú principal")).toBeVisible({
      timeout: 30_000,
    });
    await page.getByLabel("Abrir menú principal").click();
    await expect(
      page.getByRole("menubar", { name: "Menú principal" }),
    ).toBeVisible();
    await page.getByRole("menuitem", { name: "Ver" }).click();
    await expect(
      page.getByRole("menuitem", { name: "Pantalla completa" }),
    ).toBeVisible();
  });
});
