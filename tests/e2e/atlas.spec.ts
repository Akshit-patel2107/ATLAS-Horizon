import { expect, test } from "@playwright/test";

test("Homepage showcases Void/Ivory dot-matrix Bloom/Orb/Horizon artwork, interactive chart & radar, and links to observatory terminal", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/Markets don.?t guess/i)).toBeVisible();
  await expect(page.getByTestId("home-hero-section")).toBeVisible();
  await expect(page.getByTestId("atlas-price-chart")).toBeVisible();
  await expect(page.getByTestId("home-radar-demo")).toBeVisible();
  await expect(page.getByText(/Frequently Asked Questions/i)).toBeVisible();

  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(13, 13, 13)");

  await page.getByTestId("skip-to-terminal").click();
  await expect(page).toHaveURL(/\/app/);
  await expect(page.getByTestId("atlas-app-shell")).toBeVisible({ timeout: 15_000 });
});

test("Inner /app Observatory runs Analyse Market, Analyse Company, Ask ATLAS Dock, Orbit Switcher, Radial Radar, Multi-Pane Chart + ATLAS Read without errors", async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const failedReqs: string[] = [];
  page.on("console", (msg) => { if (msg.type() === "error") consoleErrors.push(msg.text()); });
  page.on("pageerror", (err) => { pageErrors.push(err.message); });
  page.on("response", (r) => { if (r.status() >= 400 && !r.url().includes("favicon")) failedReqs.push(`${r.status()} ${r.url()}`); });

  await page.goto("/app");
  await expect(page.getByTestId("stage-today")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("investigation-trail")).toBeVisible();
  await expect(page.getByTestId("orbit-switcher")).toBeVisible();

  // Click "Analyse Market" -> Ask ATLAS dock must open cleanly with structured report & zero React crash!
  await page.getByRole("button", { name: "Analyse Market" }).click();
  await expect(page.getByTestId("ask-atlas-dock")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("ai-structured-report")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByTestId("ai-structured-report")).toContainText(/NIFTY 50/i, { timeout: 25_000 });

  // Ask a direct Hindi/Hinglish/custom question via Ask ATLAS input
  await page.getByTestId("ai-drawer-input").fill("RELIANCE ka RSI aur trend kaise hai?");
  await page.getByTestId("ask-atlas-dock").getByRole("button", { name: "Ask" }).click();
  await expect(page.getByTestId("ai-structured-report")).toContainText(/RELIANCE/i, { timeout: 25_000 });

  // Collapse Ask ATLAS dock cleanly
  await page.getByTestId("ask-atlas-toggle").click();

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

  // Click "Analyse" inside Company Workspace -> verifies TCS technical synthesis & sources render cleanly
  await page.getByTestId("stage-company").getByRole("button", { name: "Analyse" }).click();
  await expect(page.getByTestId("ask-atlas-dock")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("ai-structured-report")).toContainText(/TCS/i, { timeout: 25_000 });
  await expect(page.getByTestId("ai-structured-report")).toContainText(/RSI\(14\)/i, { timeout: 25_000 });

  // Collapse dock before checking remaining stages
  await page.getByTestId("ask-atlas-toggle").click();

  // Radial Radar check
  await page.getByTestId("stage-btn-radar").click();
  await expect(page.getByTestId("stage-radar")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("radar-radial-field")).toBeVisible();

  // Navigate remaining orbit screens and verify none are blank!
  for (const st of ["universe", "derivatives", "portfolio", "theses", "journal", "forecast", "research", "intelligence", "settings"]) {
    await page.getByTestId(`stage-btn-${st}`).click();
    await expect(page.getByTestId(`stage-${st}`)).toBeVisible({ timeout: 10_000 });
  }

  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
  expect(failedReqs).toEqual([]);
});
