import { expect, test } from "@playwright/test";

import { ENGINEER, OPERATOR, signIn } from "./helpers";

// backend/scripts/e2e_server.py imports the demonstration documents without vectors, so
// search uses keywords and shows the keyword notice, with or without Ollama.

test("knowledge: an operator searches and opens the cited section", async ({ page }) => {
  await signIn(page, OPERATOR.email, "/knowledge");
  await expect(page.getByRole("heading", { name: "Knowledge" })).toBeVisible();

  const documents = page.getByRole("list", { name: "Documents" });
  await expect(documents.getByRole("listitem")).toHaveCount(6);
  await expect(documents.getByText("Routine maintenance")).toHaveCount(0);
  await expect(documents.getByText("Searchable by keywords only").first()).toBeVisible();

  await page.getByLabel("Question").fill("possible causes of high oil temperature");
  await page.getByRole("button", { name: "Search" }).click();
  const results = page.getByRole("region", { name: "Search results" });
  await expect(results.getByRole("note").filter({ hasText: "found by shared words only" })).toBeVisible();
  await expect(results.getByRole("note").filter({ hasText: "not proof that the question is answered" })).toBeVisible();
  const first = results.getByRole("listitem").first();
  await expect(first.getByText("Demonstration document written for ForgeSight.", { exact: false })).toBeVisible();

  await first.getByRole("link", { name: /^High oil temperature: / }).click();
  await expect(page.getByRole("heading", { level: 1, name: "High oil temperature" })).toBeVisible();
  await expect(page.getByRole("note").filter({ hasText: "Not for real maintenance." })).toBeVisible();
  await expect(page.getByRole("region", { name: "Possible causes of high oil temperature" })).toBeVisible();
});

test("knowledge: no matching passage gives no answer, and a too-short question is refused", async ({ page }) => {
  await signIn(page, OPERATOR.email, "/knowledge");

  await page.getByLabel("Question").fill("ab");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText("Write at least 3 characters.")).toBeVisible();

  await page.getByLabel("Question").fill("zebra giraffe penguin");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText("No answer in the documents")).toBeVisible();
  await expect(page.getByText("No passage shares a word with the question.")).toBeVisible();
});

test("knowledge: the restricted document is for engineers, and hidden from operators", async ({ page, browser }) => {
  await signIn(page, ENGINEER.email, "/knowledge");
  const documents = page.getByRole("list", { name: "Documents" });
  await expect(documents.getByRole("listitem")).toHaveCount(7);
  await documents.getByRole("link", { name: /Routine maintenance/ }).click();
  const title = page.getByRole("heading", { level: 1, name: "Routine maintenance" });
  await expect(title).toBeVisible();
  await expect(page.locator("header").filter({ has: title }).getByText("Engineers and admins")).toBeVisible();
  await expect(page.getByRole("region", { name: "Every year" })).toBeVisible();

  const operator = await browser.newPage();
  try {
    await signIn(operator, OPERATOR.email, "/knowledge/DOC-07");
    await expect(operator.getByText("Document not found")).toBeVisible();
    await operator.goto("/knowledge");
    await operator.getByLabel("Question").fill("change the oil filter every year");
    await operator.getByRole("button", { name: "Search" }).click();
    const results = operator.getByRole("region", { name: "Search results" });
    await expect(results.getByRole("listitem").first()).toBeVisible();
    // Other documents mention "(see DOC-07)" in their text; no result may come from it.
    await expect(results.getByText("DOC-07", { exact: true })).toHaveCount(0);
    await expect(results.getByText("DOC-03", { exact: true }).first()).toBeVisible();
  } finally {
    await operator.close();
  }
});
