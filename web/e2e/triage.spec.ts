import { type Page, expect, test } from "@playwright/test";

import type { Overview } from "../src/lib/types";
import { e2eServer } from "./backend";
import { ADMIN, OPERATOR, apiCall, apiStatus, signIn } from "./helpers";

// Files run in name order, so this one runs after machines.spec.ts, whose first test needs a
// database without readings. Later steps here use the alerts reviewed by earlier ones.
test.describe.configure({ mode: "serial" });

// When the rule baseline's two alerts began (backend/scripts/e2e_server.py alerts).
const FIRST = "2 Feb, 00:15";
const SECOND = "2 Feb, 01:10";
const HEADLINE = "The oil ran hot";
const QUESTION = "Why did the oil run hot?";

const alertRow = (page: Page, began: string) =>
  page.getByRole("main").getByRole("link", { name: /Rule baseline/ }).filter({ hasText: began });

async function openAlert(page: Page, began: string) {
  await page.goto("/alerts");
  await alertRow(page, began).click();
  await expect(page.getByRole("heading", { level: 1, name: HEADLINE })).toBeVisible();
}

async function setOperatorMachines(page: Page, machineIds: string[]) {
  const users = (await apiCall(page, "/admin/users")).json as { id: number; email: string }[];
  const operator = users.find((u) => u.email === OPERATOR.email);
  expect(await apiStatus(page, `/admin/users/${operator?.id}/machines`, "PUT", { machine_ids: machineIds })).toBe(204);
}

test("alerts: the detectors raise alerts from stored readings", async ({ page }) => {
  // Stores two hours of readings with two hot-oil stretches and runs the real detectors on them.
  e2eServer("alerts");
  await signIn(page, ADMIN.email, "/alerts");

  await expect(page.getByRole("heading", { level: 1, name: "Alerts" })).toBeVisible();
  await expect(page.getByText("An alert is a reason to look, not a confirmed fault.")).toBeVisible();
  const month = page.getByRole("region", { name: "February 2020" });
  await expect(month.getByRole("link", { name: /Rule baseline/ })).toHaveCount(2);
  const first = alertRow(page, FIRST);
  await expect(first.getByText("Hot oil")).toBeVisible();
  await expect(first.getByText("20 min")).toBeVisible();
  await expect(first.getByText("New")).toBeVisible();
  // The readings end 30 minutes after the second alert, too soon for it to clear.
  await expect(first.getByText("Active")).toHaveCount(0);
  await expect(alertRow(page, SECOND).getByText("Active")).toBeVisible();
});

test("overview: says what needs a person first, and leads there", async ({ page }) => {
  await signIn(page, ADMIN.email);
  const { alerts, active_alerts } = (await apiCall(page, "/overview")).json as Overview;
  expect(active_alerts).toBe(1);
  expect(alerts.new).toBeGreaterThanOrEqual(2);
  await expect(page.getByRole("heading", { level: 1, name: "One alert is still active" })).toBeVisible();
  const notReviewed = page
    .getByRole("list", { name: "From readings to repairs" })
    .getByRole("link", { name: `${alerts.new} not reviewed` });
  await expect(notReviewed).toBeVisible();
  await expect(page.getByText("No air leak was reported in this period.")).toBeVisible();
  await expect(page.getByRole("list", { name: "Newest alerts to review" }).getByRole("link").first()).toBeVisible();
  // Beside the machine too, as the one red thing there.
  const stage = page.getByRole("region", { name: "Air compressor (MetroPT-3)" });
  await expect(stage.getByRole("link", { name: "Alert since 01:10" })).toBeVisible();

  await page.getByRole("link", { name: "Open the newest" }).click();
  await expect(page).toHaveURL(/\/alerts\/\d+$/);
  await expect(page.getByRole("main").getByText("Active", { exact: true })).toBeVisible();
  // Its story has no end yet.
  const replay = page.getByRole("region", { name: "Replay of the alert" });
  await replay.getByRole("slider", { name: "Time in the replay" }).press("End");
  await expect(replay.getByText(/ForgeSight raises the alert\.$/)).toBeVisible();

  // The step leads to the alerts, where the filter holds exactly as many as it counted.
  await page.goto("/");
  await notReviewed.click();
  await expect(page).toHaveURL(/\/alerts$/);
  await page.getByRole("navigation", { name: "Status" }).getByRole("link", { name: `New ${alerts.new}`, exact: true }).click();
  await expect(page).toHaveURL(/\/alerts\?status=new$/);
  await expect(page.getByRole("main").getByRole("link", { name: /Rule baseline|Isolation Forest/ })).toHaveCount(alerts.new);
});

test("alerts: the detail separates readings, model estimate and review", async ({ page }) => {
  await signIn(page, ADMIN.email, "/alerts");
  await openAlert(page, FIRST);
  await expect(page.getByRole("main").getByText("2 Feb 2020, 00:15 to 00:35 (20 min), noticed by Rule baseline")).toBeVisible();
  await expect(page.getByText("Cleared", { exact: true })).toBeVisible();

  // The replay names what happens; it can be moved with the keyboard.
  const stage = page.getByRole("region", { name: "Replay of the alert" });
  const time = stage.getByRole("slider", { name: "Time in the replay" });
  await time.press("Home");
  await expect(stage.getByText("The hour before the alert.")).toBeVisible();
  await time.press("End");
  await expect(stage.getByText("The readings are no longer unusual.")).toBeVisible();

  const unusual = page.getByRole("region", { name: "What was unusual" });
  await expect(unusual.getByText("An alert is a reason to look, not a confirmed fault.")).toBeVisible();
  const oil = unusual.getByRole("region", { name: "Hottest oil" });
  await expect(oil.getByText("150.0 °C")).toBeVisible();
  await expect(oil.getByText("Higher than normal")).toBeVisible();
  const load = unusual.getByRole("region", { name: "Time spent pumping" });
  await expect(load.getByText("0%", { exact: true })).toBeVisible();
  await expect(load.getByText("Normal", { exact: true })).toBeVisible();

  const readings = page.getByRole("region", { name: "Observed readings" });
  await expect(readings.getByRole("img", { name: /Oil temperature in °C around the alert/ })).toBeVisible();
  // Every chart says what to see in it.
  const oilChart = readings.getByRole("region", { name: "Oil temperature" });
  await expect(oilChart.getByText(/^Up to 150\.0 °C\. Higher than normal: usually up to \d+\.\d °C in February\.$/)).toBeVisible();
  await expect(oilChart.getByText(/^February's limit \d+\.\d$/)).toBeVisible();
  await expect(readings.getByRole("region", { name: "Motor" }).getByText(/during the alert\.$|of the alert\.$/)).toBeVisible();
  await expect(readings.getByRole("region", { name: "Air in the tank" }).getByText(/^Down to .* bar\. Normal: usually .* bar or more in February\.$/)).toBeVisible();

  // The scores are folded away, and say that they are estimates.
  const estimate = page.getByRole("region", { name: "Model estimate" });
  await expect(estimate.getByRole("img")).toHaveCount(0);
  await estimate.getByText("Model estimate").click();
  await expect(estimate.getByText(/A score is an estimate, not a measurement\./)).toBeVisible();
  await expect(estimate.getByText("Hottest oil")).toBeVisible();
  await expect(estimate.getByRole("img")).toHaveCount(0);
  await estimate.getByText("For engineers").click();
  await expect(estimate.getByText(/by model detectors-v1, one score per 5-minute window/)).toBeVisible();
  await expect(estimate.getByRole("img", { name: /Rule baseline score per 5-minute window/ })).toBeVisible();
  await expect(estimate.getByRole("img", { name: /Compressor \(TP2\) and air tank/ })).toBeVisible();
  const outside = estimate.getByRole("row").filter({ hasText: "Oil temperature, average" });
  await expect(outside.getByText("150.0 °C")).toBeVisible();
});

test("alerts: an admin acknowledges, then resolves with an outcome and a note", async ({ page }) => {
  await signIn(page, ADMIN.email, "/alerts");
  await openAlert(page, FIRST);

  await page.getByRole("button", { name: "Acknowledge" }).click();
  await expect(page.getByText("Alert acknowledged")).toBeVisible();
  const review = page.getByRole("region", { name: "Review" });
  await expect(review.getByText("Acknowledged by Ayesha Admin")).toBeVisible();
  // Beside the headline too, with the day.
  await expect(page.getByText(/^Acknowledged by Ayesha Admin, \d+ \w+ \d{4}$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Acknowledge" })).toHaveCount(0);

  await page.getByRole("button", { name: "Resolve" }).click();
  const dialog = page.getByRole("dialog", { name: "What did you find?" });
  await dialog.getByRole("button", { name: "Resolve alert" }).click();
  await expect(dialog.getByText("Choose an outcome.")).toBeVisible();
  await expect(dialog.getByText("Write what was checked and found.")).toBeVisible();
  await dialog.getByRole("radio", { name: /^No fault found/ }).check();
  await dialog.getByLabel("Note").fill("Test data: the oil reading was set to 150 °C on purpose.");
  await dialog.getByRole("button", { name: "Resolve alert" }).click();

  await expect(page.getByText("Alert resolved")).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await expect(review.getByText("No fault found")).toBeVisible();
  await expect(review.getByText("Test data: the oil reading was set to 150 °C on purpose.")).toBeVisible();
  await expect(review.getByText("Resolved by Ayesha Admin")).toBeVisible();
  await expect(page.getByText(/^Resolved by Ayesha Admin, \d+ \w+ \d{4}$/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Resolve" })).toHaveCount(0);

  await page.goto("/alerts?status=resolved");
  await expect(alertRow(page, FIRST)).toBeVisible();
  await expect(alertRow(page, SECOND)).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Status" }).getByRole("link", { name: /^Resolved 1$/ })).toHaveAttribute(
    "aria-current",
    "page",
  );
});

test("alerts: an operator sees only assigned machines' alerts and cannot resolve", async ({ page, browser }) => {
  const operator = await browser.newPage();
  await signIn(operator, OPERATOR.email, "/alerts");
  await expect(operator.getByText("No alerts yet")).toBeVisible();

  await signIn(page, ADMIN.email, "/alerts");
  const alertPath = await alertRow(page, SECOND).getAttribute("href");
  await operator.goto(alertPath ?? "/alerts");
  await expect(operator.getByText("Alert not found")).toBeVisible();

  await setOperatorMachines(page, ["compressor-001"]);
  try {
    await operator.goto(alertPath ?? "/alerts");
    await operator.getByRole("button", { name: "Acknowledge" }).click();
    await expect(operator.getByRole("region", { name: "Review" }).getByText("Acknowledged by Omar Operator")).toBeVisible();
    await expect(operator.getByRole("button", { name: "Resolve" })).toHaveCount(0);
    await expect(operator.getByRole("button", { name: "Start investigation" })).toHaveCount(0);
    // The API refuses a resolve from an operator even without the form.
    const id = alertPath?.split("/").pop();
    expect(await apiStatus(operator, `/alerts/${id}/resolve`, "POST", { outcome: "inconclusive", note: "x" })).toBe(403);
  } finally {
    await setOperatorMachines(page, []);
    await operator.close();
  }
});

test("alerts: the machine page shows them on a timeline and in the charts", async ({ page }) => {
  await signIn(page, ADMIN.email, "/machines/compressor-001");
  await expect(page.getByRole("region", { name: "Trends" }).getByRole("list", { name: "Legend" }).first()).toContainText("Alert");
  const timeline = page.getByRole("region", { name: "Alerts" });
  await expect(timeline.getByText("Rule baseline")).toBeVisible();
  await timeline.getByRole("link", { name: /^Rule baseline: Hot oil \(resolved\), 2020-02-02 00:15 UTC/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: HEADLINE })).toBeVisible();
});

test("investigations: an admin starts one from an alert and reads the checked explanation", async ({ page }) => {
  await signIn(page, ADMIN.email, "/alerts");
  await openAlert(page, FIRST);
  await expect(page.getByRole("region", { name: "Investigations" })).toHaveCount(0);
  await page.getByRole("button", { name: "Start investigation" }).click();

  await expect(page.getByRole("heading", { level: 1, name: QUESTION })).toBeVisible();
  await expect(page.getByText(/^Investigation \d+, started by Ayesha Admin/)).toBeVisible();

  // An earlier test resolved the alert: what a person found answers the question.
  const answer = page.getByRole("region", { name: "Answer" });
  await expect(answer.getByRole("heading", { name: "No fault found" })).toBeVisible();
  await expect(answer.getByText(/^Answered by Ayesha Admin/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Resolve the alert" })).toHaveCount(0);

  // What was measured is there at once, and so is what could not be collected.
  const happened = page.getByRole("region", { name: "What happened" });
  await expect(happened.getByRole("img", { name: /The alert lasts from 00:15 to 00:35\.$/ })).toBeVisible();
  await expect(happened.getByText("150.0 °C")).toBeVisible();
  await expect(happened.getByText("High", { exact: true })).toHaveCount(1);
  await expect(happened.getByText(/No document passages are prepared/)).toBeVisible();
  await expect(happened.getByText(/before the alert\.$/)).toHaveCount(0);

  // The e2e server runs explanation jobs with a scripted model; the page refreshes until done.
  const explanation = page.getByRole("region", { name: "Explanation" });
  await expect(explanation.getByRole("heading", { name: "Written by AI, not verified" })).toBeVisible({ timeout: 20_000 });
  await expect(explanation.getByText("Ideas to look into, not confirmed faults")).toBeVisible();
  await expect(explanation.getByText("The AI gave no check that rests on a document.")).toBeVisible();
  // What a reason rests on opens under it.
  const source = explanation.getByText(/^Highest oil temperature 150\.0 °C; in February the hottest reading/);
  await expect(source).toBeHidden();
  await explanation.getByText("The high readings may come from the test data", { exact: true }).click();
  await expect(source).toBeVisible();

  // All the rest is folded away, not left out.
  const evidence = page.getByRole("region", { name: "All the evidence" });
  await expect(evidence.getByRole("region", { name: "Observed facts" })).toBeHidden();
  await evidence.getByText("All the evidence").click();
  await expect(evidence.getByRole("region", { name: "Observed facts" }).getByText(/^Motor running/)).toBeVisible();
  await expect(evidence.getByRole("region", { name: "Model estimate" }).getByText(/Peak score .+, threshold/)).toBeVisible();
  await expect(
    evidence.getByRole("region", { name: "Missing evidence" }).getByText(/No document passages are prepared/),
  ).toBeVisible();
  const how = page.getByRole("region", { name: "How the AI got there" });
  await how.getByText("How the AI got there").click();
  await expect(how.getByText("The alert's high windows are the starting point.")).toBeVisible();
  await expect(how.getByText(/1 sentence failed and is not shown\./)).toBeVisible();
  await expect(how.getByText(/Written by e2e-scripted-model/)).toBeVisible();
  await expect(page.getByText("This sentence cites missing evidence.")).toHaveCount(0);

  await page.getByRole("link", { name: "Alert, 2 Feb 2020, 00:15" }).click();
  const listed = page.getByRole("region", { name: "Investigations" }).getByRole("link", { name: /^Investigation \d+/ });
  await expect(listed).toHaveCount(1);
  await expect(listed.getByText("Explained")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open investigation" })).toBeVisible();
});

test("investigations: an operator opens one on an assigned machine but cannot start one", async ({ page, browser }) => {
  await signIn(page, ADMIN.email, "/alerts");
  await openAlert(page, FIRST);
  const alertId = page.url().split("/").pop();
  const investigationPath = await page.getByRole("link", { name: "Open investigation" }).getAttribute("href");

  const operator = await browser.newPage();
  await signIn(operator, OPERATOR.email, investigationPath ?? "/");
  await expect(operator.getByText("Investigation not found")).toBeVisible();

  await setOperatorMachines(page, ["compressor-001"]);
  try {
    await operator.goto(investigationPath ?? "/");
    await expect(operator.getByRole("heading", { level: 1, name: QUESTION })).toBeVisible();
    await expect(operator.getByRole("button", { name: "Create ticket" })).toHaveCount(0);
    await operator.goto(`/alerts/${alertId}`);
    await expect(operator.getByRole("link", { name: "Open investigation" })).toBeVisible();
    await expect(operator.getByRole("button", { name: /Start investigation|Investigate again/ })).toHaveCount(0);
    // The API refuses an operator even without the button.
    expect(await apiStatus(operator, "/investigations", "POST", { alert_id: Number(alertId) })).toBe(403);
  } finally {
    await setOperatorMachines(page, []);
    await operator.close();
  }
});

test("tickets: an admin creates one from an investigation and changes its status", async ({ page }) => {
  await signIn(page, ADMIN.email, "/alerts");
  await openAlert(page, FIRST);
  await page.getByRole("link", { name: "Open investigation" }).click();
  await page.getByRole("button", { name: "Create ticket" }).click();

  const dialog = page.getByRole("dialog", { name: "Create ticket" });
  await dialog.getByRole("button", { name: "Create ticket" }).click();
  await expect(dialog.getByText("Enter a title.")).toBeVisible();
  await expect(dialog.getByText("Write what should be done.")).toBeVisible();
  await dialog.getByLabel("Title").fill("Check the oil cooler");
  await dialog.getByLabel("Work to do").fill("Clean the cooler and read the oil temperature again.");
  await dialog.getByRole("group", { name: "Priority" }).getByRole("button", { name: "High" }).click();
  await dialog.getByRole("button", { name: "Create ticket" }).click();

  await expect(page.getByRole("heading", { level: 1, name: "Check the oil cooler" })).toBeVisible();
  const work = page.getByRole("region", { name: "Work to do" });
  await expect(work.getByText("Clean the cooler and read the oil temperature again.")).toBeVisible();
  await expect(page.getByText("High priority")).toBeVisible();
  const history = page.getByRole("region", { name: "History" });
  await expect(history.getByRole("listitem")).toHaveCount(1);

  const status = page.getByRole("group", { name: "Status" });
  await expect(status.getByRole("button", { name: "Open" })).toHaveAttribute("aria-pressed", "true");
  await status.getByRole("button", { name: "In progress" }).click();
  await expect(history.getByText("Status changed from Open to In progress")).toBeVisible();
  await expect(history.getByText("Ayesha Admin")).toHaveCount(2);
  await expect(status.getByRole("button", { name: "In progress" })).toHaveAttribute("aria-pressed", "true");

  // The investigation now links to its ticket instead of offering a second one.
  await page.getByRole("link", { name: /^Investigation \d+$/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: QUESTION })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Ticket \d+ In progress$/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create ticket" })).toHaveCount(0);

  await page.goto("/tickets?status=done");
  await expect(page.getByText("No tickets with this status")).toBeVisible();
  await page.getByRole("navigation", { name: "Status" }).getByRole("link", { name: /^In progress 1$/ }).click();
  await expect(page.getByRole("link", { name: /Check the oil cooler/ })).toBeVisible();
});

test("tickets: an operator reads those of assigned machines but cannot change them", async ({ page, browser }) => {
  await signIn(page, ADMIN.email, "/tickets");
  const path = await page.getByRole("link", { name: /Check the oil cooler/ }).getAttribute("href");

  const operator = await browser.newPage();
  await signIn(operator, OPERATOR.email, "/tickets");
  await expect(operator.getByText("No tickets yet")).toBeVisible();
  await operator.goto(path ?? "/");
  await expect(operator.getByText("Ticket not found")).toBeVisible();

  await setOperatorMachines(page, ["compressor-001"]);
  try {
    await operator.goto(path ?? "/");
    await expect(operator.getByRole("heading", { level: 1, name: "Check the oil cooler" })).toBeVisible();
    await expect(operator.getByText("Engineers and admins change tickets.")).toBeVisible();
    await expect(operator.getByRole("group")).toHaveCount(0);
    // The API refuses an operator even without the controls.
    expect(await apiStatus(operator, path ?? "/", "PATCH", { status: "done" })).toBe(403);
  } finally {
    await setOperatorMachines(page, []);
    await operator.close();
  }
});

test("investigations: a reason is short, and leads to the passage it rests on", async ({ page }) => {
  e2eServer("explained");
  await signIn(page, ADMIN.email, "/alerts");
  await openAlert(page, SECOND);
  await page.getByRole("link", { name: "Open investigation" }).click();

  await expect(page.getByText("No readings for 30 min before the alert.")).toBeVisible();
  const explanation = page.getByRole("region", { name: "Explanation" });
  // A list of causes in one sentence reads as a list.
  await expect(explanation.getByText("Dirty or blocked oil cooler", { exact: true })).toBeVisible();
  await expect(explanation.getByText("Check the oil cooler for blockages or dirt.")).toBeVisible();
  await expect(explanation.getByText(/does not mention it: highest oil temperature 150\.0 °C\.$/)).toBeVisible();

  // The AI's whole sentence, then its sources by name, then the passage itself. With the keyboard too.
  const whole = explanation.getByText(/possibly due to a leak or valve fault/);
  await expect(whole).toBeHidden();
  const reason = explanation.locator("summary").filter({ hasText: "Leak or valve fault" });
  await reason.press("Enter");
  await expect(whole).toBeVisible();
  const passage = explanation.getByText(/None of these signs proves a leak on its own/).first();
  await expect(passage).toBeHidden();
  await explanation.locator("summary").filter({ hasText: "Finding an air leak" }).first().click();
  await expect(passage).toBeVisible();
  await explanation.getByRole("link", { name: "Open the document" }).first().click();
  await expect(page).toHaveURL(/\/knowledge\/DOC-02#section-signs-in-the-data$/);

  // The question is still open, so the page says where its answer belongs.
  await page.goBack();
  await page.getByRole("link", { name: "Resolve the alert" }).click();
  await expect(page.getByRole("heading", { level: 1, name: HEADLINE })).toBeVisible();
});
