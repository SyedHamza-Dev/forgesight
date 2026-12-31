import { expect, test } from "@playwright/test";

import { e2eServer } from "./backend";
import { ADMIN, OPERATOR, signIn } from "./helpers";

const MACHINE = "Air compressor (MetroPT-3)";

// In order: the first test needs the database before any replay.
test.describe.configure({ mode: "serial" });

test("machines: listed without data, with an empty state on the detail page", async ({ page }) => {
  await signIn(page, ADMIN.email);
  await expect(page.getByRole("heading", { level: 1, name: "Waiting for the first readings" })).toBeVisible();
  await expect(page.getByText("No readings yet")).toBeVisible();

  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Machines" }).click();
  const card = page.getByRole("link", { name: /Air compressor/ });
  await expect(card.getByText("No data yet")).toBeVisible();
  await card.click();

  await expect(page.getByRole("heading", { level: 1, name: MACHINE })).toBeVisible();
  // Next.js keeps a hidden copy of the page before this one, which says the same.
  await expect(page.getByText("No readings yet").filter({ visible: true })).toHaveCount(1);
});

test("machines: an operator sees only assigned machines", async ({ page }) => {
  await signIn(page, OPERATOR.email);
  await expect(page.getByText("No machines assigned to you")).toBeVisible();
  await page.goto("/machines");
  await expect(page.getByText("No machines assigned to you")).toBeVisible();
  await page.goto("/machines/compressor-001");
  await expect(page.getByText("Machine not found")).toBeVisible();
});

test("machines: after a replay, every sensor shows under its part, with attribution", async ({ page }) => {
  // Sends 30 events through the ingest API and runs one worker batch (backend/scripts/e2e_server.py).
  e2eServer("replay");
  await signIn(page, ADMIN.email, "/machines");
  const card = page.getByRole("link", { name: /Air compressor/ });
  await expect(card.getByText("Receiving readings")).toBeVisible();
  await expect(card.getByText("1 Feb 2020, 00:04")).toBeVisible();
  await card.click();

  // At rest the page shows the newest reading itself, not an average.
  const sensors = page.getByRole("region", { name: "Sensors" });
  await expect(sensors.getByText("Newest reading, 1 Feb 2020, 00:04")).toBeVisible();
  const compressor = sensors.getByRole("region", { name: "Compressor" });
  await expect(compressor.getByText("8.95 bar")).toBeVisible();
  await expect(compressor.getByText("63.4 °C")).toBeVisible();
  await expect(sensors.getByRole("region", { name: "Motor" }).getByText("5.91 A")).toBeVisible();
  await expect(sensors.getByRole("region", { name: "Separator" }).getByText("9.34 bar")).toBeVisible();
  // -0.02 bar is a real reading, kept as it is.
  await expect(sensors.getByRole("region", { name: "Dryer" }).getByText("-0.02 bar")).toBeVisible();
  const row = (name: string) => compressor.locator("dl > div").filter({ hasText: name });
  await expect(row("DV electric").getByText("On", { exact: true })).toBeVisible();
  await expect(row("COMP").getByText("Open", { exact: true })).toBeVisible();
  await expect(row("Oil level").getByText("Off", { exact: true })).toBeVisible();
  await expect(sensors.locator("dl > div")).toHaveCount(15);

  // What each sensor means, on demand and without a pointer.
  const glossary = page.getByRole("region", { name: "What each sensor means" });
  await glossary.getByText("What each sensor means").click();
  await expect(glossary.getByText("Active when pressure drops below 7 bar.")).toBeVisible();

  await expect(page.getByText("2020-02-01 00:04:50 UTC")).toBeVisible();
  await expect(page.getByRole("link", { name: /MetroPT-3 dataset.*CC BY 4\.0/ })).toBeVisible();
  await expect(page.getByRole("note").filter({ hasText: "Not live equipment." })).toBeVisible();
});

test("machines: moving through the replay with the keyboard changes every sensor", async ({ page }) => {
  // At rest the page keeps six hours, one frame per minute; stage.spec.ts tests it with arrivals.
  e2eServer("quiet");
  await signIn(page, ADMIN.email, "/machines/compressor-001");
  const stage = page.getByRole("region", { name: "Replay of the last hours" });
  const sensors = page.getByRole("region", { name: "Sensors" });
  const time = stage.getByRole("slider", { name: "Time in the replay" });
  await time.press("Home");
  // Minutes are counted back from the newest reading (00:04:50), so the first one starts at
  // 23:59:50. It holds five readings: 3.80 A three times and 5.91 A twice.
  await expect(sensors.getByText("Average of the minute at 23:59, 31 Jan 2020")).toBeVisible();
  await expect(sensors.getByRole("region", { name: "Motor" }).getByText("4.64 A")).toBeVisible();

  // An arrow key moves by one minute, in both directions.
  await time.press("ArrowRight");
  await expect(sensors.getByText("Average of the minute at 00:00, 1 Feb 2020")).toBeVisible();
  await time.press("ArrowRight");
  await expect(sensors.getByText("Average of the minute at 00:01, 1 Feb 2020")).toBeVisible();
  await time.press("ArrowLeft");
  await expect(sensors.getByText("Average of the minute at 00:00, 1 Feb 2020")).toBeVisible();

  // Played from there, it comes to rest on the newest reading itself.
  await stage.getByRole("button", { name: "Play the last 6 hours" }).click();
  await expect(stage.getByText("The last 6 hours in fast motion. Every reading below follows.")).toBeVisible();
  await expect(sensors.getByText("Newest reading, 1 Feb 2020, 00:04")).toBeVisible();
  await expect(stage.getByRole("button", { name: "Play the last 6 hours" })).toBeVisible();
});

test("machines: trends show charts, a table view and a chosen time range", async ({ page }) => {
  await signIn(page, ADMIN.email, "/machines/compressor-001");
  const trends = page.getByRole("region", { name: "Trends" });
  await expect(trends.getByRole("link", { name: "1 day" })).toHaveAttribute("aria-current", "page");
  await expect(trends.getByRole("img", { name: /Compressor \(TP2\) and air tank \(reservoirs\) pressure/ })).toBeVisible();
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
  await expect(trends.getByText(/One point per 72 s/)).toBeVisible();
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
