import { execFileSync } from "node:child_process";

import { expect, test } from "@playwright/test";

import { ADMIN, OPERATOR, signIn } from "./helpers";

const MACHINE = "Air compressor (MetroPT-3)";

// In order: the first test needs the database before any replay.
test.describe.configure({ mode: "serial" });

test("machines: listed without data, with an empty state on the detail page", async ({ page }) => {
  await signIn(page, ADMIN.email);
  await expect(page).toHaveURL("/machines");

  const row = page.getByRole("link", { name: /Air compressor/ });
  await expect(row.getByText("No data")).toBeVisible();
  await row.click();

  await expect(page.getByRole("heading", { name: MACHINE })).toBeVisible();
  await expect(page.getByText("No readings yet")).toBeVisible();
});

test("machines: an operator sees only assigned machines", async ({ page }) => {
  await signIn(page, OPERATOR.email);

  await expect(page.getByText("No machines assigned to you")).toBeVisible();
  await page.goto("/machines/compressor-001");
  await expect(page.getByText("Machine not found")).toBeVisible();
});

test("machines: after a replay, latest values, signals and attribution show", async ({ page }) => {
  // Sends 30 events through the ingest API and runs one worker batch (backend/scripts/e2e_server.py).
  execFileSync("uv", ["run", "python", "scripts/e2e_server.py", "replay"], {
    cwd: "../backend",
    stdio: "inherit",
  });
  await signIn(page, ADMIN.email);
  await expect(page.getByText("Receiving")).toBeVisible();
  await page.getByRole("link", { name: /Air compressor/ }).click();

  await expect(page.getByText("2020-02-01 00:04:50 UTC")).toBeVisible();
  const pressures = page.getByRole("region", { name: "Pressures" });
  await expect(pressures.getByText("TP2")).toBeVisible();
  await expect(pressures.getByText("8.95")).toBeVisible();
  const motor = page.getByRole("region", { name: "Motor and oil" });
  await expect(motor.getByText("5.91")).toBeVisible();
  await expect(motor.getByText("°C")).toBeVisible();

  const signals = page.getByRole("region", { name: "Digital signals" });
  const outletValve = signals.getByRole("listitem").filter({ hasText: "DV electric" });
  await expect(outletValve.getByText("Active", { exact: true })).toBeVisible();
  const oilLevel = signals.getByRole("listitem").filter({ hasText: "Oil level" });
  await expect(oilLevel.getByText("Inactive")).toBeVisible();

  await expect(page.getByRole("link", { name: /MetroPT-3 dataset.*CC BY 4\.0/ })).toBeVisible();
  await expect(page.getByText("Not live equipment")).toBeVisible();
});

test("machines: trends show charts, a table view and a chosen time range", async ({ page }) => {
  await signIn(page, ADMIN.email, "/machines/compressor-001");
  const trends = page.getByRole("region", { name: "Trends" });
  await expect(trends.getByRole("link", { name: "1 day" })).toHaveAttribute("aria-current", "page");
  await expect(trends.getByRole("img", { name: /Compressor \(TP2\) and reservoir pressure/ })).toBeVisible();
  await expect(trends.locator("svg.recharts-surface").first()).toBeVisible();

  // The same numbers as a table: average, minimum and maximum per bucket.
  const motor = trends.getByRole("region", { name: "Motor current" });
  await motor.getByRole("button", { name: "Table" }).click();
  await expect(motor.getByRole("columnheader", { name: "Motor current min (A)" })).toBeVisible();
  await expect(motor.locator("tbody")).toContainText("3.80");
  await expect(motor.locator("tbody")).toContainText("5.91");

  await trends.getByRole("link", { name: "6 hours" }).click();
  await expect(page).toHaveURL(/range=6h/);
  await expect(trends.getByRole("link", { name: "6 hours" })).toHaveAttribute("aria-current", "page");
  await expect(trends.getByText(/one point per 72 s/)).toBeVisible();
});

test("machines: the page asks for new data every 10 seconds", async ({ page }) => {
  await signIn(page, ADMIN.email, "/machines/compressor-001");
  await page.getByRole("region", { name: "Trends" }).waitFor();

  // router.refresh() re-requests the page's server components (an RSC request).
  const refresh = await page.waitForRequest(
    (r) => r.url().includes("/machines/compressor-001") && r.headers()["rsc"] === "1",
    { timeout: 15_000 },
  );
  expect(refresh.method()).toBe("GET");
});
