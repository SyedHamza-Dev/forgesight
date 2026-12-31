import { type Locator, type Page, expect, test } from "@playwright/test";

import { e2eServer } from "./backend";
import { ADMIN, signIn } from "./helpers";

// The machine follows the readings that arrive while a page is open. Files run in name order, so
// this one runs before triage.spec.ts, whose readings are from a later day and take over from here.
// Several steps wait for the page's own clock, up to ten seconds each.
test.describe.configure({ mode: "serial", timeout: 60_000 });

/** The next minutes of one replay run, from 06:00: pumping while the tank rises to `bar`, resting while it falls. */
const arrive = (minutes: number, bar: number) => e2eServer("arrive", minutes, bar);

const overviewStage = (page: Page) => page.getByRole("region", { name: "Air compressor (MetroPT-3)" });
const timeOf = (stage: Locator) => stage.getByRole("slider", { name: "Time in the replay" });

/** Running animations in the pictures of the page. */
const moving = (page: Page) =>
  page.evaluate(
    () =>
      document
        .getAnimations()
        .filter((a) => a.playState === "running" && (a.effect as KeyframeEffect).target?.closest("svg")).length,
  );

/** Leaves the tab, or comes back to it. A test's page always counts as visible, so it is told. */
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((value) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (value ? "hidden" : "visible") });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);

test.beforeAll(() => {
  e2eServer("replay");
  e2eServer("quiet");
});

test("stage: a page that is open follows a replay from the moment it starts", async ({ page }) => {
  await signIn(page, ADMIN.email);
  const stage = overviewStage(page);
  await expect(stage.getByText("No new readings")).toBeVisible();

  arrive(5, 9.5);
  // While nothing arrives, the page looks for a new replay every ten seconds.
  await expect(stage.getByText("Receiving readings")).toBeVisible({ timeout: 15_000 });
  const time = timeOf(stage);
  await expect(time).toHaveAttribute("aria-valuetext", "1 Feb 2020, 06:04. Pumping air, oil 63 °C, air tank 9.5 bar, filling.");
  await expect(stage.getByText("Filling", { exact: true })).toBeVisible();
  // It follows instead of playing the past by itself, and it moves.
  await expect(stage.getByRole("button", { name: "Play the last hour" })).toBeVisible();
  expect(await moving(page)).toBeGreaterThan(0);

  // The next readings do not only replace the last ones: the picture passes through them.
  await time.evaluate((slider) => {
    const seen = new Set<string | null>();
    new MutationObserver(() => seen.add(slider.getAttribute("aria-valuetext"))).observe(slider, { attributes: true });
    Object.assign(window, { seen });
  });
  arrive(5, 8.6);
  await expect(time).toHaveAttribute("aria-valuetext", "1 Feb 2020, 06:09. Resting, oil 63 °C, air tank 8.6 bar, emptying.");
  await expect(stage.getByText("Emptying", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { seen: Set<string> }).seen.size)).toBeGreaterThan(4);
});

test("stage: looking back keeps the moment, and one click returns to the newest reading", async ({ page }) => {
  arrive(5, 9.5);
  await signIn(page, ADMIN.email, "/machines/compressor-001");
  const stage = page.getByRole("region", { name: "Replay of the last hours" });
  const sensors = page.getByRole("region", { name: "Sensors" });
  const newest = stage.getByRole("button", { name: "Newest reading" });
  await expect(sensors.getByText("Newest reading, 1 Feb 2020, 06:14")).toBeVisible();
  await expect(newest).toHaveCount(0);

  // The hour is cut into steps of 12 seconds, and the one with the first reading starts at 05:59:50.
  await timeOf(stage).press("Home");
  await expect(sensors.getByText("Reading at 05:59, 1 Feb 2020")).toBeVisible();
  const news = page.waitForResponse(async (r) => r.url().includes("/readings?after=") && (await r.json()).length > 0);
  arrive(5, 8.6);
  await news;
  await expect(sensors.getByText("Reading at 05:59, 1 Feb 2020")).toBeVisible();

  await newest.click();
  await expect(sensors.getByText("Newest reading, 1 Feb 2020, 06:19")).toBeVisible();
  await expect(sensors.getByRole("region", { name: "Air tank" }).getByText("8.60 bar")).toBeVisible();
  await expect(sensors.getByRole("region", { name: "Motor" }).getByText("0.04 A")).toBeVisible();
  await expect(newest).toHaveCount(0);
});

test("stage: whoever comes back to the tab has missed nothing", async ({ page }) => {
  arrive(1, 8.7);
  await signIn(page, ADMIN.email);
  const stage = overviewStage(page);
  const time = timeOf(stage);
  await expect(time).toHaveAttribute("aria-valuetext", /^1 Feb 2020, 06:20\./);

  await setHidden(page, true);
  arrive(35, 8.1);
  await setHidden(page, false);
  await expect(time).toHaveAttribute("aria-valuetext", /^1 Feb 2020, 06:55\. Resting, oil 63 °C, air tank 8\.1 bar/);
  // One line without a hole: it is begun once.
  const line = stage.locator('svg[preserveAspectRatio="none"] path[stroke]').first();
  expect((await line.getAttribute("d"))?.match(/M/g)).toHaveLength(1);
});

test("stage: with reduced motion the values follow and nothing moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  arrive(1, 8.2);
  await signIn(page, ADMIN.email);
  const stage = overviewStage(page);
  await expect(stage.getByText("Receiving readings")).toBeVisible();
  arrive(3, 9.2);
  await expect(timeOf(stage)).toHaveAttribute("aria-valuetext", /^1 Feb 2020, 06:59\. Pumping air, .* 9\.2 bar, filling\.$/);
  expect(await moving(page)).toBe(0);
});

test("stage: without new readings the machine stands still", async ({ page }) => {
  e2eServer("quiet");
  await signIn(page, ADMIN.email, "/machines/compressor-001");
  await expect(page.getByText("No new readings").filter({ visible: true })).toBeVisible();
  const stage = page.getByRole("region", { name: "Replay of the last hours" });
  await expect(timeOf(stage)).toHaveAttribute("aria-valuetext", /^1 Feb 2020, 06:59\. Pumping air/);
  expect(await moving(page)).toBe(0);

  await stage.getByRole("button", { name: "Play the last 6 hours" }).click();
  await expect.poll(() => moving(page)).toBeGreaterThan(0);
});
