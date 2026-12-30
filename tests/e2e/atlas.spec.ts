import { expect, test } from "@playwright/test";

test("Homepage scroll narrative covers all 6 stages, attribution footer, and resolves to workspace", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("See the Market. Understand Everything.")).toBeVisible();
  await expect(page.getByText(/Data: NSE via Yahoo Finance public archive/i)).toBeVisible();

  const docHeight = await page.evaluate(() => document.body.scrollHeight);

  // Stage 1-2: Candles + Volume
  await page.evaluate((y) => window.scrollTo(0, y), Math.round(docHeight * 0.25));
  await expect(page.getByText("NIFTY 50 · NSE")).toBeVisible({ timeout: 5_000 });

  // Stage 3: Indicators + 60 sessions
  await page.evaluate((y) => window.scrollTo(0, y), Math.round(docHeight * 0.45));
  await expect(page.getByText("60 sessions · Session 2026-12-29")).toBeVisible({ timeout: 5_000 });
  await expect(page.getByText("RSI(14)", { exact: true })).toBeVisible();
  await expect(page.getByText("MACD(12, 26, 9)", { exact: true })).toBeVisible();

  // Stage 4: Breadth & 11 sectors
  await page.evaluate((y) => window.scrollTo(0, y), Math.round(docHeight * 0.56));
  await expect(page.getByText(/BREADTH \(2026-12-29\)/i)).toBeVisible({ timeout: 5_000 });

  // Stage 5: Derivatives option chain waterfall
  await page.evaluate((y) => window.scrollTo(0, y), Math.round(docHeight * 0.70));
  await expect(page.getByText("OPTION CHAIN WATERFALL · 2027-01-07")).toBeVisible({ timeout: 5_000 });

  // Stage 6: Resolution into interactive workspace + Beacon
  await page.evaluate((y) => window.scrollTo(0, y), docHeight);
  await expect(page.getByTestId("tour-resolved-workspace")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("You are now in ATLAS.")).toBeVisible();
  await expect(page.getByTestId("beacon-trigger")).toBeVisible();
});

test("Homepage reduced-motion renders final workspace statically", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByTestId("tour-resolved-workspace")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/Reduced-motion summary/i)).toBeVisible();
  await expect(page.getByTestId("beacon-trigger")).toBeVisible();
});

test("Workspace /app has zero forbidden layouts, navigates via Beacon, and imports CSV fixtures", async ({ page }) => {
  await page.goto("/app?view=instrument&instrument=NSE:IDX:NIFTY50");
  await expect(page.getByTestId("canvas-instrument")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("instrument-price")).toBeVisible();
  await expect(page.getByTestId("freshness-badge").first()).toHaveAttribute("data-data-type", "HISTORICAL");
  await expect(page.getByTestId("depth-layer").getByTestId("freshness-badge")).toHaveAttribute("data-data-type", "SIMULATED");
  await expect(page.getByTestId("indicator-strip")).toBeVisible();
  await expect(page.getByTestId("atlas-price-chart")).toHaveAttribute("aria-label", /chart/i);

  // Forbidden layout audit: no left sidebar, no persistent top nav tabs, no watchlist tables outside lightweight-charts canvas
  const layoutAudit = await page.evaluate(() => {
    const appTables = Array.from(document.querySelectorAll("table")).filter(
      (t) => !t.closest("[data-testid='atlas-price-chart']")
    ).length;
    const navs = document.querySelectorAll("nav").length;
    const leftFixedAsides = Array.from(document.querySelectorAll("aside")).filter((el) => {
      const r = el.getBoundingClientRect();
      return r.left === 0 && r.height > 300;
    }).length;
    return { appTables, navs, leftFixedAsides };
  });
  expect(layoutAudit.appTables).toBe(0);
  expect(layoutAudit.navs).toBe(0);
  expect(layoutAudit.leftFixedAsides).toBe(0);

  // Beacon -> Opportunity Radar
  await page.keyboard.press("Control+k");
  await page.getByTestId("beacon-input").fill("Opportunity Radar");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("canvas-radar")).toBeVisible({ timeout: 10_000 });

  // Beacon -> Derivatives & load sample CSV fixture
  await page.keyboard.press("Control+k");
  await page.getByTestId("beacon-input").fill("Derivatives & Option Chain");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("canvas-derivatives")).toBeVisible({ timeout: 10_000 });
  await page.getByTestId("load-sample-options-csv").click();
  await expect(page.getByTestId("canvas-derivatives").getByTestId("freshness-badge").first()).toHaveAttribute("data-data-type", "HISTORICAL");

  // Beacon -> Company Intelligence & load sample CSV fixture
  await page.keyboard.press("Control+k");
  await page.getByTestId("beacon-input").fill("Company Intelligence");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("canvas-company")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/Status: UNAVAILABLE/i)).toBeVisible();
  await page.getByTestId("load-sample-fundamentals-csv").click();
  await expect(page.getByTestId("imported-fundamentals-view")).toBeVisible();
});
