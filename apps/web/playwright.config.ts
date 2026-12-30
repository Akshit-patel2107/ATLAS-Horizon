import fs from "fs";
import path from "path";
import { defineConfig } from "@playwright/test";

const localAppData = process.env.LOCALAPPDATA || "";
const cachedChrome = path.join(localAppData, "ms-playwright", "chromium-1155", "chrome-win", "chrome.exe");

export default defineConfig({
  testDir: "../../tests/e2e",
  timeout: 60_000,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3010",
    headless: true,
    launchOptions: fs.existsSync(cachedChrome) ? { executablePath: cachedChrome } : undefined,
  },
});
