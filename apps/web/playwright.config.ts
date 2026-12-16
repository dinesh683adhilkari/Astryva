import { existsSync } from "node:fs";

import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against the PRODUCTION build (`npm run build` first) on port 3123, using the
 * live Supabase project from .env.local. Test users are created/deleted with the admin API and
 * e-mail links are minted with generateLink, so no e-mail is sent.
 *
 *   npm run build && npm run test:e2e
 */
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const PORT = 3123;
const BASE_URL = `http://localhost:${PORT}`;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1, // shared auth rate limits on the live project
  retries: 0,
  reporter: [["list"]],
  timeout: 60_000,
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] }, grep: /@mobile/ },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { SITE_URL: BASE_URL },
  },
});
