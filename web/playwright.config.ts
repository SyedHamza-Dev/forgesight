import { defineConfig, devices } from "@playwright/test";

import { E2E_PORT, IN_DOCKER, SERVE } from "./e2e/backend";

const WEB_PORT = 3001;

/**
 * Browser tests against the real API and a throwaway database (forgesight_e2e).
 * Needs the Postgres container running, and uv on the PATH or FORGESIGHT_E2E_DOCKER=1
 * (e2e/backend.ts). Ports 3001 and 8001 must be free.
 */
export default defineConfig({
  testDir: "./e2e",
  // The tests share one database, so they run one at a time.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? "github" : "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: `http://localhost:${WEB_PORT}`,
    // Locally the installed Edge is used, so no browser download is needed.
    channel: process.env.CI ? undefined : "msedge",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      ...SERVE,
      url: `http://127.0.0.1:${E2E_PORT}/health`,
      reuseExistingServer: false,
      timeout: IN_DOCKER ? 300_000 : 120_000, // Docker may build the image first
    },
    {
      command: `npm run build && npm run start -- -p ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}/login`,
      env: { BACKEND_URL: `http://127.0.0.1:${E2E_PORT}`, NEXT_DIST_DIR: ".next-e2e" },
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
  globalTeardown: "./e2e/teardown.ts",
});
