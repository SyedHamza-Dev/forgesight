import { expect, test } from "@playwright/test";

import { ADMIN, OPERATOR, PASSWORD, fillLogin, signIn } from "./helpers";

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
  await expect(page.getByRole("heading", { name: "Machines" })).toBeVisible();

  await page.getByRole("button", { name: new RegExp(ADMIN.name) }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
});

test("operator has no Admin section and is refused admin pages", async ({ page }) => {
  await signIn(page, OPERATOR.email);
  // Home leads to the machines list until the overview arrives in M8.
  await expect(page).toHaveURL("/machines");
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
