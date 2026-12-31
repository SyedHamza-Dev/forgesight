import { expect, test } from "@playwright/test";

import { ADMIN, OPERATOR, PASSWORD, signIn } from "./helpers";

// Later steps change the user created in the first one.
test.describe.configure({ mode: "serial" });

const NEW = { name: "New Colleague", email: "colleague@example.com" };

test.beforeEach(async ({ page }) => {
  await signIn(page, ADMIN.email, "/admin/users");
});

const row = (page: import("@playwright/test").Page, name: string) =>
  page.getByRole("list", { name: "Users" }).getByRole("listitem").filter({ hasText: name });

test("lists users; your own row has no actions", async ({ page }) => {
  await expect(row(page, OPERATOR.name)).toBeVisible();
  await expect(row(page, ADMIN.name).getByText("(you)")).toBeVisible();
  await expect(row(page, ADMIN.name).getByRole("button", { name: /Actions for/ })).toHaveCount(0);
  await expect(row(page, ADMIN.name).getByText("Every machine")).toBeVisible();
});

test("add user: validates, creates, and reports a duplicate email", async ({ page }) => {
  await page.getByRole("button", { name: "Add user" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Add user" }).click();
  await expect(dialog.getByText("Enter a name.")).toBeVisible();
  await expect(dialog.getByText("Enter a valid email address.")).toBeVisible();
  await expect(dialog.getByText("Use at least 12 characters.")).toBeVisible();

  await dialog.getByLabel("Name").fill(NEW.name);
  await dialog.getByLabel("Email").fill(NEW.email);
  await dialog.getByRole("group", { name: "Role" }).getByRole("button", { name: "Engineer" }).click();
  await expect(dialog.getByText("Also resolves alerts")).toBeVisible();
  await dialog.getByLabel("Password").fill(PASSWORD);
  await dialog.getByRole("button", { name: "Add user" }).click();
  await expect(page.getByText(`${NEW.name} can now sign in`)).toBeVisible();
  await expect(row(page, NEW.name).getByText("Engineer", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Add user" }).click();
  await dialog.getByLabel("Name").fill("Someone Else");
  await dialog.getByLabel("Email").fill(NEW.email);
  await dialog.getByLabel("Password").fill(PASSWORD);
  await dialog.getByRole("button", { name: "Add user" }).click();
  await expect(dialog.getByText("A user with this email already exists.")).toBeVisible();
});

test("change role", async ({ page }) => {
  await row(page, NEW.name).getByRole("button", { name: /Actions for/ }).click();
  await page.getByRole("menuitem", { name: "Change role" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Save role" })).toBeDisabled();
  await dialog.getByRole("radio", { name: /^Operator/ }).check();
  await dialog.getByRole("button", { name: "Save role" }).click();
  await expect(page.getByText(`${NEW.name} is now an operator`)).toBeVisible();
  await expect(row(page, NEW.name).getByText("Operator", { exact: true })).toBeVisible();
});

test("assign machines", async ({ page }) => {
  await expect(row(page, NEW.name).getByText("No machines")).toBeVisible();
  await row(page, NEW.name).getByRole("button", { name: /Actions for/ }).click();
  await page.getByRole("menuitem", { name: "Assign machines" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByText("Air compressor (MetroPT-3)").click();
  await dialog.getByRole("button", { name: "Save machines" }).click();
  await expect(page.getByText(`Machines updated for ${NEW.name}`)).toBeVisible();
  await expect(row(page, NEW.name).getByText("Air compressor (MetroPT-3)")).toBeVisible();
});

test("disable asks first; a disabled user cannot sign in; enable restores", async ({ page, browser }) => {
  await row(page, NEW.name).getByRole("button", { name: /Actions for/ }).click();
  await page.getByRole("menuitem", { name: "Disable account" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm.getByText(`Disable ${NEW.name}?`)).toBeVisible();
  await confirm.getByRole("button", { name: "Disable account" }).click();
  await expect(page.getByText(`${NEW.name} is disabled`)).toBeVisible();
  await expect(row(page, NEW.name).getByText("Disabled")).toBeVisible();

  const other = await browser.newPage();
  await other.goto("/login");
  await other.getByLabel("Email").fill(NEW.email);
  await other.getByLabel("Password").fill(PASSWORD);
  await other.getByRole("button", { name: "Sign in" }).click();
  await expect(other.getByText("Wrong email or password.")).toBeVisible();
  await other.close();

  await row(page, NEW.name).getByRole("button", { name: /Actions for/ }).click();
  await page.getByRole("menuitem", { name: "Enable account" }).click();
  await expect(page.getByText(`${NEW.name} can sign in again`)).toBeVisible();
  await expect(row(page, NEW.name).getByText("Active", { exact: true })).toBeVisible();
});
