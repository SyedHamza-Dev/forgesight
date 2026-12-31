import { expect, test } from "@playwright/test";

import { ADMIN, OPERATOR, PASSWORD, fillLogin, signIn } from "./helpers";

test("the sign-in page says what this is, and that the data is historical", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { level: 1, name: /When a compressor acts strange/ })).toBeVisible();
  await expect(page.getByRole("note").filter({ hasText: "Not live equipment." })).toBeVisible();
  await expect(page.getByRole("link", { name: "MetroPT-3 dataset" })).toBeVisible();

  // The real leak replays by itself; it can be paused and moved.
  await page.getByRole("button", { name: "Pause the replay" }).click();
  await expect(page.getByRole("button", { name: "Play the replay" })).toBeVisible();
  const time = page.getByRole("slider", { name: "Time in the replay" });
  await time.press("Home");
  await expect(time).toHaveAttribute("aria-valuetext", /^15 Jul 2020, \d\d:\d\d\. .+, oil \d+ °C, air tank \d+\.\d bar\.$/);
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
