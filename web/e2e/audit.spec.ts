import { expect, test } from "@playwright/test";

import { ADMIN, OPERATOR, apiStatus, signIn } from "./helpers";

test("audit log: names, outcomes, hashed emails, request IDs and paging", async ({ page, request }) => {
  // Enough failed sign-ins (different emails, so no lockout) for a second page.
  for (let i = 0; i < 55; i++) {
    await request.post("/api/auth/login", { data: { email: `nobody${i}@example.com`, password: "wrong-password" } });
  }
  // A refusal and an administrative action, newest in the log.
  await signIn(page, OPERATOR.email);
  expect(await apiStatus(page, "/admin/users")).toBe(403);
  await page.context().clearCookies();
  await signIn(page, ADMIN.email, "/admin/audit");

  // By role, so the hidden copy Next.js keeps of the previous page never counts.
  const rows = page.getByRole("main").getByRole("listitem");
  await expect(rows).toHaveCount(50);
  await expect(page.getByRole("link", { name: "Older entries" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Newest" })).toHaveCount(0);

  const refusal = rows.filter({ hasText: "Permission check" }).first();
  const line = refusal.locator("summary");
  await expect(line.getByText(OPERATOR.name)).toBeVisible();
  await expect(line.getByText("users.manage")).toBeVisible();
  await expect(line.getByText("Denied")).toBeVisible();
  // The rest is one click away: the exact time, the action's own name and the request ID.
  await expect(refusal.getByText("permission.check")).toBeHidden();
  await line.click();
  await expect(refusal.getByText("permission.check")).toBeVisible();
  await expect(refusal.getByText(OPERATOR.email)).toBeVisible();
  await expect(refusal.getByText(/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC$/)).toBeVisible();
  await expect(refusal.getByText(/^[0-9a-f]{32}$/)).toBeVisible();

  const failure = rows.filter({ hasText: "Failed" }).first().locator("summary");
  await expect(failure.getByText("Not signed in")).toBeVisible();
  await expect(failure.getByText("Email hash")).toBeVisible();
  // The typed email is never stored, so it cannot appear.
  await expect(page.getByText("nobody", { exact: false })).toHaveCount(0);

  await page.getByRole("link", { name: "Older entries" }).click();
  await expect(page.getByRole("link", { name: "Newest" })).toBeVisible();
  await expect(rows.filter({ hasText: "User created" }).first().getByText("Command line")).toBeVisible();

  await page.getByRole("link", { name: "Newest" }).click();
  await expect(page.getByRole("link", { name: "Older entries" })).toBeVisible();
});

test("audit log: past the end, and a bad page value", async ({ page }) => {
  await signIn(page, ADMIN.email, "/admin/audit?before=1");
  await expect(page.getByText("No older entries")).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to newest" })).toBeVisible();

  await page.goto("/admin/audit?before=abc");
  await expect(page.getByRole("main").getByRole("listitem").first()).toBeVisible();
});
