import { expect, test } from "@playwright/test";

import { ADMIN, OPERATOR, signIn } from "./helpers";

// Files run in name order, so this one runs after machines.spec.ts has replayed readings and let
// the machine come to rest. stage.spec.ts checks the page while readings arrive, and
// triage.spec.ts with alerts.

test("overview: says that nothing needs attention, and shows the machine", async ({ page }) => {
  await signIn(page, ADMIN.email);
  await expect(page.getByRole("heading", { level: 1, name: "Nothing needs your attention" })).toBeVisible();
  await expect(page.getByRole("main").getByText("1 Feb 2020, 00:04")).toBeVisible();

  const steps = page.getByRole("list", { name: "From readings to repairs" });
  await expect(steps.getByRole("listitem")).toHaveCount(4);
  await expect(steps.getByRole("link", { name: /^0 alerts/ })).toBeVisible();
  await expect(page.getByText("All alerts are reviewed")).toBeVisible();

  const stage = page.getByRole("region", { name: "Air compressor (MetroPT-3)" });
  await expect(stage.getByText("No new readings")).toBeVisible();
  // The last hour plays by itself; the values are also told as text.
  await stage.getByRole("button", { name: "Pause the replay" }).click();
  const time = stage.getByRole("slider", { name: "Time in the replay" });
  await time.press("End");
  await expect(time).toHaveAttribute("aria-valuetext", "1 Feb 2020, 00:04. Pumping air, oil 63 °C, air tank 9.4 bar, not filling.");

  await stage.getByRole("link", { name: "All readings" }).click();
  await expect(page).toHaveURL("/machines/compressor-001");
});

test("overview: the last hour plays again whenever it is asked for", async ({ page }) => {
  // A browser stamps a frame with the time it began, sometimes just before the click that started
  // the replay. Here always: time must not run backwards then, or the replay stops at once.
  await page.addInitScript(() => {
    const request = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => request((now) => callback(now - 100));
  });
  await signIn(page, ADMIN.email);
  const stage = page.getByRole("region", { name: "Air compressor (MetroPT-3)" });
  const time = stage.getByRole("slider", { name: "Time in the replay" });
  // It begins at 23:59 and rests at 00:04, so in between it is moving.
  const moving = /^1 Feb 2020, 00:0[0-3]\./;
  // Once by itself, then on request.
  await expect(time).toHaveAttribute("aria-valuetext", moving);
  for (let round = 0; round < 2; round++) {
    await time.press("End");
    await stage.getByRole("button", { name: "Play the last hour" }).click();
    await expect(time).toHaveAttribute("aria-valuetext", moving);
  }
});

test("overview: with reduced motion nothing plays by itself", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, ADMIN.email);
  const stage = page.getByRole("region", { name: "Air compressor (MetroPT-3)" });
  await expect(stage.getByRole("button", { name: "Play the last hour" })).toBeVisible();
  await expect(stage.getByRole("slider", { name: "Time in the replay" })).toHaveAttribute("aria-valuetext", /00:04/);
});

test("overview: counts only what the person may see", async ({ page }) => {
  await signIn(page, OPERATOR.email);
  await expect(page.getByText("No machines assigned to you")).toBeVisible();
  await expect(page.getByRole("list", { name: "From readings to repairs" })).toHaveCount(0);
});
