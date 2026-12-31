import { expect, test } from "@playwright/test";

import { ADMIN, OPERATOR, PASSWORD, fillLogin, signIn } from "./helpers";

test("the sign-in page says what this is, and that the data is historical", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { level: 1, name: /When a compressor acts strange/ })).toBeVisible();
  await expect(page.getByRole("note").filter({ hasText: "Not live equipment." })).toBeVisible();
  await expect(page.getByRole("link", { name: "MetroPT-3 dataset" })).toBeVisible();

  // The real leak plays by itself, as an animation: nothing to click or drag. Only the keyboard finds a way to stop it.
  await expect(page.getByRole("slider")).toHaveCount(0);
  const clock = page.getByText(/^1[3-9]:\d\d$/).first();
  const before = await clock.textContent();
  await expect(clock).not.toHaveText(before!);
  const pause = page.getByRole("button", { name: "Pause the animation" });
  expect((await pause.boundingBox())!.width).toBeLessThanOrEqual(1);
  await pause.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Play the animation" })).toBeFocused();
  const stopped = await clock.textContent();
  await page.waitForTimeout(1000);
  await expect(clock).toHaveText(stopped!);
});

test("the sign-in page fits a small laptop's window without scrolling", async ({ page }) => {
  // 1920 x 1080 at 150%, less what the browser takes.
  await page.setViewportSize({ width: 1280, height: 588 });
  await page.goto("/login?expired=1");
  await page.getByText("Your session ended.").waitFor();
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
});

test("a protected page sends you to sign-in and back", async ({ page }) => {
  await page.goto("/admin/users");
  await expect(page).toHaveURL("/login?next=%2Fadmin%2Fusers");
  await fillLogin(page, ADMIN.email);
  await expect(page).toHaveURL("/admin/users");
});

test("sign-in form validates fields and reports a wrong password", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Enter a valid email address.")).toBeVisible();
  await expect(page.getByText("Enter your password.")).toBeVisible();

  await fillLogin(page, ADMIN.email, "not-the-password");
  await expect(page.getByText("Wrong email or password.")).toBeVisible();
});

test("admin sees the Admin section; sign out ends the session", async ({ page }) => {
  await signIn(page, ADMIN.email, "/admin/users");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Users" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Audit log" })).toBeVisible();

  await nav.getByRole("link", { name: "Machines" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Machines" })).toBeVisible();

  await page.getByRole("button", { name: new RegExp(ADMIN.name) }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
});

test("operator has no Admin section and is refused admin pages", async ({ page }) => {
  await signIn(page, OPERATOR.email);
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Overview" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Users" })).toHaveCount(0);

  for (const path of ["/admin/users", "/admin/audit"]) {
    await page.goto(path);
    await expect(page.getByText("You do not have access to this page")).toBeVisible();
  }
});

test("a session the API no longer accepts returns to sign-in with a message", async ({ page, context }) => {
  await signIn(page, ADMIN.email);
  // Same effect as an expired or revoked session: the cookie is there, the API rejects it.
  const session = (await context.cookies()).find((c) => c.name === "forgesight_session");
  expect(session).toBeDefined();
  await context.addCookies([{ ...session!, value: "not-a-valid-token" }]);

  await page.goto("/admin/audit");
  await expect(page).toHaveURL(/\/login\?.*expired=1/);
  await expect(page.getByText("Your session ended. Sign in again to continue.")).toBeVisible();
  await fillLogin(page, ADMIN.email, PASSWORD);
  await expect(page).toHaveURL("/admin/audit");
});

test("on a phone the menu opens in a sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await fillLogin(page, ADMIN.email);
  await page.getByRole("button", { name: "Open menu" }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Users" })).toBeVisible();
});

test("a wrong address says so and leads back", async ({ page }) => {
  await signIn(page, OPERATOR.email);
  const response = await page.goto("/nothing-here");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await page.getByRole("link", { name: "Go to the overview" }).click();
  await expect(page).toHaveURL("/");
});
