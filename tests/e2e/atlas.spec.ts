import { expect, test } from "@playwright/test";

test("Homepage showcases product hero chart, interactive radar demo, FAQ, and links to terminal", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Prove or disprove your market reason, backed by primary records.")).toBeVisible();
  await expect(page.getByTestId("home-hero-section")).toBeVisible();
  await expect(page.getByTestId("atlas-price-chart")).toBeVisible();
  await expect(page.getByTestId("home-radar-demo")).toBeVisible();
  await expect(page.getByText(/Frequently Asked Questions/i)).toBeVisible();

  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(7, 8, 13)");

  await page.getByTestId("skip-to-terminal").click();
  await expect(page).toHaveURL(/\/app/);
  await expect(page.getByTestId("atlas-app-shell")).toBeVisible({ timeout: 15_000 });
});

test("Obsidian Precision Terminal loads Today, Universe Treemap, Company Multi-Pane Chart + ATLAS Read, Research Lab, Theses, Journal & Forecast without errors", async ({ page }) => {
  const consoleErrors: string[] = [];
  const failedReqs: string[] = [];
  page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
  page.on("response", (r) => { if (r.status() >= 400 && !r.url().includes("favicon")) failedReqs.push(`${r.status()} ${r.url()}`); });

  await page.goto("/app");
  await expect(page.getByTestId("stage-today")).toBeVisible({ timeout: 15_000 });

  // Ctrl+K search -> TCS
  await page.keyboard.press("Control+k");
  await expect(page.getByTestId("command-palette-dialog")).toBeVisible();
  await page.getByTestId("command-palette-input").fill("TCS");
  await expect(page.getByText("INE467B01029")).toBeVisible({ timeout: 8_000 });
  await page.getByText("INE467B01029").first().click();

  // Multi-pane chart + OHLC legend + right-panel ATLAS Read
  await expect(page.getByTestId("stage-company")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("chart-ohlc-legend")).toBeVisible();
  await expect(page.getByTestId("evidence-drawer")).toBeVisible();

  // Navigate inner screens and verify none are blank!
  for (const st of ["universe", "radar", "derivatives", "portfolio", "theses", "journal", "forecast", "research", "intelligence", "settings"]) {
    await page.getByTestId(`stage-btn-${st}`).click();
    await expect(page.getByTestId(`stage-${st}`)).toBeVisible({ timeout: 10_000 });
  }

  expect(consoleErrors).toEqual([]);
  expect(failedReqs).toEqual([]);
});
