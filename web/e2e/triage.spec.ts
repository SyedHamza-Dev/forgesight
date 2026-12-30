import { execFileSync } from "node:child_process";

import { type Page, expect, test } from "@playwright/test";

import { ADMIN, OPERATOR, apiCall, apiStatus, signIn } from "./helpers";

// Files run in name order, so this one runs after machines.spec.ts, whose first test needs a
// database without readings. Later steps here use the alerts reviewed by earlier ones.
test.describe.configure({ mode: "serial" });

// Raise times of the rule baseline's two alerts (backend/scripts/e2e_server.py alerts).
const FIRST = "2020-02-02 00:30 UTC";
const SECOND = "2020-02-02 01:25 UTC";

async function setOperatorMachines(page: Page, machineIds: string[]) {
  const users = (await apiCall(page, "/admin/users")).json as { id: number; email: string }[];
  const operator = users.find((u) => u.email === OPERATOR.email);
  expect(await apiStatus(page, `/admin/users/${operator?.id}/machines`, "PUT", { machine_ids: machineIds })).toBe(204);
}

test("alerts: the detectors raise alerts from stored readings", async ({ page }) => {
  // Stores two hours of readings with two hot-oil stretches and runs the real detectors on them.
  execFileSync("uv", ["run", "python", "scripts/e2e_server.py", "alerts"], { cwd: "../backend", stdio: "inherit" });
  await signIn(page, ADMIN.email, "/alerts");

  await expect(page.getByRole("heading", { name: "Alerts" })).toBeVisible();
  const rows = page.getByRole("row").filter({ hasText: "Rule baseline" });
  await expect(rows).toHaveCount(2);
  const first = rows.filter({ hasText: FIRST });
  await expect(first.getByText("20 min")).toBeVisible();
  await expect(first.getByText("Cleared")).toBeVisible();
  await expect(first.getByText("New")).toBeVisible();
});

test("alerts: the detail separates readings, model estimate and review", async ({ page }) => {
  await signIn(page, ADMIN.email, "/alerts");
  await page.getByRole("link", { name: FIRST }).click();

  await expect(page.getByRole("heading", { name: "Rule baseline alert" })).toBeVisible();
  await expect(
    page.getByRole("note").filter({ hasText: "It is a reason to look, not a confirmed fault." }),
  ).toBeVisible();

  const inShort = page.getByRole("region", { name: "In short" });
  const oil = inShort.getByRole("listitem").filter({ hasText: "The oil reached" });
  await expect(oil.getByText("150.0 °C")).toBeVisible();
  await expect(oil.getByText("Outside February")).toBeVisible();
  const load = inShort.getByRole("listitem").filter({ hasText: "under load" });
  await expect(load.getByText("0%", { exact: true })).toBeVisible();
  await expect(load.getByText("Within February")).toBeVisible();

  const readings = page.getByRole("region", { name: "Observed readings" });
  await expect(readings.getByRole("img", { name: /Oil temperature in °C around the alert/ })).toBeVisible();

  const estimate = page.getByRole("region", { name: "Model estimate" });
  await expect(estimate.getByText("Model detectors-v1.", { exact: false })).toBeVisible();
  await expect(estimate.getByRole("img", { name: /Rule baseline score per 5-minute window/ })).toBeVisible();
  const outside = estimate.getByRole("row").filter({ hasText: "Oil temperature, average" });
  await expect(outside.getByText("150.0 °C")).toBeVisible();
});

test("alerts: an admin acknowledges, then resolves with an outcome and a note", async ({ page }) => {
  await signIn(page, ADMIN.email, "/alerts");
  await page.getByRole("link", { name: FIRST }).click();
  const review = page.getByRole("region", { name: "Review" });

  await review.getByRole("button", { name: "Acknowledge" }).click();
  await expect(page.getByText("Alert acknowledged")).toBeVisible();
  await expect(review.getByText("Ayesha Admin")).toBeVisible();
  await expect(review.getByRole("button", { name: "Acknowledge" })).toHaveCount(0);

  await review.getByRole("button", { name: "Resolve alert" }).click();
  await expect(review.getByText("Choose an outcome.")).toBeVisible();
  await expect(review.getByText("Write what was checked and found.")).toBeVisible();
  await review.getByText("No fault found", { exact: true }).click();
  await review.getByLabel("Note").fill("Test data: the oil reading was set to 150 °C on purpose.");
  await review.getByRole("button", { name: "Resolve alert" }).click();

  await expect(page.getByText("Alert resolved")).toBeVisible();
  await expect(review.getByText("Test data: the oil reading was set to 150 °C on purpose.")).toBeVisible();
  await expect(review.getByRole("button", { name: "Resolve alert" })).toHaveCount(0);

  await page.goto("/alerts?status=resolved");
  await expect(page.getByRole("link", { name: FIRST })).toBeVisible();
  await expect(page.getByRole("link", { name: SECOND })).toHaveCount(0);
});

test("alerts: an operator sees only assigned machines' alerts and cannot resolve", async ({ page, browser }) => {
  const operator = await browser.newPage();
  await signIn(operator, OPERATOR.email, "/alerts");
  await expect(operator.getByText("No alerts yet")).toBeVisible();

  await signIn(page, ADMIN.email, "/alerts");
  const alertPath = await page.getByRole("link", { name: SECOND }).getAttribute("href");
  await operator.goto(alertPath ?? "/alerts");
  await expect(operator.getByText("Alert not found")).toBeVisible();

  await setOperatorMachines(page, ["compressor-001"]);
  try {
    await operator.goto(alertPath ?? "/alerts");
    const review = operator.getByRole("region", { name: "Review" });
    await expect(review.getByText("Engineers and admins resolve alerts.")).toBeVisible();
    await expect(review.getByRole("button", { name: "Resolve alert" })).toHaveCount(0);
    await review.getByRole("button", { name: "Acknowledge" }).click();
    await expect(review.getByText("Omar Operator")).toBeVisible();
    // The API refuses a resolve from an operator even without the form.
    const id = alertPath?.split("/").pop();
    expect(await apiStatus(operator, `/alerts/${id}/resolve`, "POST", { outcome: "inconclusive", note: "x" })).toBe(403);
  } finally {
    await setOperatorMachines(page, []);
    await operator.close();
  }
});

test("alerts: the machine page shows them on a timeline", async ({ page }) => {
  await signIn(page, ADMIN.email, "/machines/compressor-001");
  const timeline = page.getByRole("region", { name: "Alerts" });
  await expect(timeline.getByText("Rule baseline")).toBeVisible();
  await timeline.getByRole("link", { name: /Rule baseline: Alert \d+, resolved/ }).click();
  await expect(page.getByRole("heading", { name: "Rule baseline alert" })).toBeVisible();
});

test("investigations: an admin starts one from an alert and reads the checked explanation", async ({ page }) => {
  await signIn(page, ADMIN.email, "/alerts");
  await page.getByRole("link", { name: FIRST }).click();
  const section = page.getByRole("region", { name: "Investigations" });
  await expect(section.getByText("Nobody has investigated this alert yet.")).toBeVisible();
  await section.getByRole("button", { name: "Start investigation" }).click();

  await expect(page.getByRole("heading", { name: /^Investigation \d+$/ })).toBeVisible();
  const facts = page.getByRole("region", { name: "Observed facts" });
  const oil = facts.getByRole("listitem").filter({ hasText: "Highest oil temperature 150.0 °C" });
  await expect(oil.getByText("Outside February")).toBeVisible();
  await expect(page.getByRole("region", { name: "Model estimate" }).getByText("Peak score", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Missing evidence" }).getByText(/No document passages are prepared/),
  ).toBeVisible();

  // The e2e server runs explanation jobs with a scripted model; the page refreshes until done.
  const explanation = page.getByRole("region", { name: "Explanation" });
  await expect(explanation.getByText("The alert's high windows are the starting point.")).toBeVisible({ timeout: 20_000 });
  await expect(explanation.getByText("Generated, not verified")).toBeVisible();
  await expect(explanation.getByText("1 sentence failed code's checks and is not shown.")).toBeVisible();
  await expect(explanation.getByText("This sentence cites missing evidence.")).toHaveCount(0);
  await expect(explanation.getByText(/Written by e2e-scripted-model/)).toBeVisible();

  await explanation.getByRole("link", { name: "Evidence A1" }).click();
  await expect(page).toHaveURL(/#evidence-A1$/);

  await page.getByRole("link", { name: /^Rule baseline alert \d+$/ }).click();
  const listed = page.getByRole("region", { name: "Investigations" });
  await expect(listed.getByRole("link", { name: /^Investigation \d+$/ })).toBeVisible();
  await expect(listed.getByText("Explained")).toBeVisible();
});

test("investigations: an operator opens one on an assigned machine but cannot start one", async ({ page, browser }) => {
  await signIn(page, ADMIN.email, "/alerts");
  await page.getByRole("link", { name: FIRST }).click();
  await expect(page.getByRole("heading", { name: "Rule baseline alert" })).toBeVisible();
  const alertId = page.url().split("/").pop();
  const investigationPath = await page
    .getByRole("region", { name: "Investigations" })
    .getByRole("link", { name: /^Investigation \d+$/ })
    .first()
    .getAttribute("href");

  const operator = await browser.newPage();
  await signIn(operator, OPERATOR.email, investigationPath ?? "/");
  await expect(operator.getByText("Investigation not found")).toBeVisible();

  await setOperatorMachines(page, ["compressor-001"]);
  try {
    await operator.goto(investigationPath ?? "/");
    await expect(operator.getByRole("heading", { name: /^Investigation \d+$/ })).toBeVisible();
    await operator.goto(`/alerts/${alertId}`);
    const section = operator.getByRole("region", { name: "Investigations" });
    await expect(section.getByText("Engineers and admins start investigations.")).toBeVisible();
    await expect(section.getByRole("button", { name: "Start investigation" })).toHaveCount(0);
    // The API refuses an operator even without the button.
    expect(await apiStatus(operator, "/investigations", "POST", { alert_id: Number(alertId) })).toBe(403);
  } finally {
    await setOperatorMachines(page, []);
    await operator.close();
  }
});

test("tickets: an admin creates one from an investigation and changes its status", async ({ page }) => {
  await signIn(page, ADMIN.email, "/alerts");
  await page.getByRole("link", { name: FIRST }).click();
  await page
    .getByRole("region", { name: "Investigations" })
    .getByRole("link", { name: /^Investigation \d+$/ })
    .click();
  await page.getByRole("region", { name: "Ticket" }).getByRole("button", { name: "Create ticket" }).click();

  const dialog = page.getByRole("dialog", { name: "Create ticket" });
  await dialog.getByRole("button", { name: "Create ticket" }).click();
  await expect(dialog.getByText("Enter a title.")).toBeVisible();
  await expect(dialog.getByText("Write what should be done.")).toBeVisible();
  await dialog.getByLabel("Title").fill("Check the oil cooler");
  await dialog.getByLabel("Work to do").fill("Clean the cooler and read the oil temperature again.");
  await dialog.getByLabel("Priority").click();
  await page.getByRole("option", { name: "High" }).click();
  await dialog.getByRole("button", { name: "Create ticket" }).click();

  await expect(page.getByRole("heading", { name: "Check the oil cooler" })).toBeVisible();
  const work = page.getByRole("region", { name: "Work to do" });
  await expect(work.getByText("Clean the cooler and read the oil temperature again.")).toBeVisible();
  await expect(page.getByText("High priority")).toBeVisible();
  const history = page.getByRole("region", { name: "History" });
  await expect(history.getByRole("listitem")).toHaveCount(1);

  await page.getByRole("combobox", { name: "Status" }).click();
  await page.getByRole("option", { name: "In progress" }).click();
  await expect(history.getByText("Status changed from Open to In progress")).toBeVisible();
  await expect(history.getByText("Ayesha Admin")).toHaveCount(2);

  // The investigation now links to its ticket instead of offering a second one.
  await page.getByRole("link", { name: /^Investigation \d+$/ }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const block = page.getByRole("region", { name: "Ticket" });
  await expect(block.getByRole("link", { name: /^Ticket \d+: Check the oil cooler$/ })).toBeVisible();
  await expect(block.getByText("In progress")).toBeVisible();
  await expect(block.getByRole("button", { name: "Create ticket" })).toHaveCount(0);

  await page.goto("/tickets?status=done");
  await expect(page.getByText("No tickets with this status")).toBeVisible();
  await page.getByRole("navigation", { name: "Status" }).getByRole("link", { name: "In progress" }).click();
  await expect(page.getByRole("link", { name: "Check the oil cooler" })).toBeVisible();
});

test("tickets: an operator reads those of assigned machines but cannot change them", async ({ page, browser }) => {
  await signIn(page, ADMIN.email, "/tickets");
  const path = await page.getByRole("link", { name: "Check the oil cooler" }).getAttribute("href");

  const operator = await browser.newPage();
  await signIn(operator, OPERATOR.email, "/tickets");
  await expect(operator.getByText("No tickets yet")).toBeVisible();
  await operator.goto(path ?? "/");
  await expect(operator.getByText("Ticket not found")).toBeVisible();

  await setOperatorMachines(page, ["compressor-001"]);
  try {
    await operator.goto(path ?? "/");
    await expect(operator.getByRole("heading", { name: "Check the oil cooler" })).toBeVisible();
    await expect(operator.getByText("Engineers and admins change tickets.")).toBeVisible();
    await expect(operator.getByRole("combobox")).toHaveCount(0);
    // The API refuses an operator even without the controls.
    expect(await apiStatus(operator, path ?? "/", "PATCH", { status: "done" })).toBe(403);
  } finally {
    await setOperatorMachines(page, []);
    await operator.close();
  }
});
