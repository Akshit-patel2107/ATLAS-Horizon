import { expect, test } from "@playwright/test";

test("Obsidian scroll narrative covers 10 chapters, disclosure footer, and links to terminal", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("The world moves on information.")).toBeVisible();
  await expect(page.getByText(/Illustrative geometric series for narrative demonstration/i)).toBeVisible();
  await expect(page.getByTestId("skip-to-terminal")).toBeVisible();

  const docHeight = await page.evaluate(() => document.body.scrollHeight);
  await page.evaluate((y) => window.scrollTo(0, y), Math.round(docHeight * 0.55));
  await expect(page.getByTestId("narrative-copy-stage")).toBeVisible();

  // Verify Obsidian dark ground (zero green/light regression)
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(7, 8, 13)");

  await page.getByTestId("skip-to-terminal").click();
  await expect(page).toHaveURL(/\/app/);
  await expect(page.getByTestId("atlas-app-shell")).toBeVisible({ timeout: 15_000 });
});

test("Reduced-motion narrative renders accessible static chapters", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByTestId("narrative-reduced-motion")).toBeVisible();
  await expect(page.getByText("10 · The Instrument")).toBeVisible();
});

test("Obsidian Focus Workspace supports Command Bar search, Company Lens, Derivatives, Replay, and AI Evidence Drawer", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  await page.goto("/app");
  await expect(page.getByTestId("stage-today")).toBeVisible({ timeout: 15_000 });

  // Zero left-sidebar layout audit
  const leftFixedAsides = await page.evaluate(() => {
    return Array.from(document.querySelectorAll("aside")).filter((el) => {
      const r = el.getBoundingClientRect();
      return r.left === 0 && r.height > 300;
    }).length;
  });
  expect(leftFixedAsides).toBe(0);

  // Command Bar (Ctrl+K) -> search TCS and jump to Company stage
  await page.keyboard.press("Control+k");
  await expect(page.getByTestId("command-palette-dialog")).toBeVisible();
  await page.getByTestId("command-palette-input").fill("TCS");
  await expect(page.getByText("INE467B01029")).toBeVisible({ timeout: 8_000 });
  await page.getByText("INE467B01029").first().click();

  await expect(page.getByTestId("atlas-price-chart")).toBeVisible({ timeout: 10_000 });

  // Open Evidence & AI Drawer
  await page.getByTestId("evidence-toggle").click();
  await expect(page.getByTestId("evidence-drawer")).toBeVisible();
  await page.getByTestId("ai-drawer-input").fill("Analyse TCS technicals");
  await page.getByTestId("ai-drawer-input").press("Enter");
  await expect(page.getByTestId("ai-structured-report")).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "Close" }).click();

  // Stage transitions
  await page.getByTestId("stage-btn-derivatives").click();
  await expect(page.getByTestId("stage-derivatives")).toBeVisible({ timeout: 10_000 });

  await page.getByTestId("stage-btn-replay").click();
  await expect(page.getByTestId("stage-replay")).toBeVisible({ timeout: 10_000 });

  expect(consoleErrors).toEqual([]);
});
