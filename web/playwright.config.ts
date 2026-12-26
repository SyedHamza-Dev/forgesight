import { defineConfig, devices } from "@playwright/test";

const WEB_PORT = 3001;
const API_PORT = 8001;

/**
 * Browser tests against the real API and a throwaway database (forgesight_e2e).
 * Needs the Postgres container running and uv on the PATH. Ports 3001 and 8001 must be free.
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
      command: "uv run python scripts/e2e_server.py serve",
      cwd: "../backend",
      url: `http://127.0.0.1:${API_PORT}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `npm run build && npm run start -- -p ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}/login`,
      env: { BACKEND_URL: `http://127.0.0.1:${API_PORT}`, NEXT_DIST_DIR: ".next-e2e" },
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
  globalTeardown: "./e2e/teardown.ts",
});
