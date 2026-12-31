import { type Page, expect, test } from "@playwright/test";

import type { SearchAnswer } from "../src/lib/types";
import { ENGINEER, OPERATOR, signIn } from "./helpers";

// backend/scripts/e2e_server.py imports the demonstration documents without vectors, so
// search uses keywords and shows the keyword notice, with or without Ollama.

async function ask(page: Page, question: string): Promise<SearchAnswer> {
  await page.getByLabel("Question").fill(question);
  const answered = page.waitForResponse((r) => r.url().endsWith("/api/knowledge/search"));
  await page.getByRole("button", { name: "Search" }).click();
  return (await answered).json();
}

test("knowledge: an operator searches and opens the cited section", async ({ page }) => {
  await signIn(page, OPERATOR.email, "/knowledge");
  await expect(page.getByRole("heading", { level: 1, name: "Knowledge" })).toBeVisible();

  const documents = page.getByRole("list", { name: "Documents" });
  await expect(documents.getByRole("listitem")).toHaveCount(6);
  await expect(documents.getByText("Routine maintenance")).toHaveCount(0);
  await expect(documents.getByText("searchable by keywords only").first()).toBeVisible();
  await expect(page.getByText("Not from any manufacturer, and not for real maintenance.")).toBeVisible();

  await ask(page, "possible causes of high oil temperature");
  const results = page.getByRole("region", { name: "Search results" });
  await expect(results.getByRole("note").filter({ hasText: "found by shared words only" })).toBeVisible();
  await expect(results.getByRole("note").filter({ hasText: "not proof that the question is answered" })).toBeVisible();
  await expect(results.getByText("Demonstration document written for ForgeSight.", { exact: false })).toBeVisible();

  // The best passage in full, with its source; one click leads to its place in the document.
  const best = results.getByRole("listitem").first();
  await expect(best.getByText("DOC-03", { exact: true })).toBeVisible();
  const section = (await best.getByRole("heading").textContent()) ?? "";
  await best.getByRole("link", { name: "Open in the document" }).click();
  await expect(page).toHaveURL(/\/knowledge\/DOC-03#section-/);
  await expect(page.getByRole("heading", { level: 1, name: "High oil temperature" })).toBeVisible();
  await expect(page.getByRole("note").filter({ hasText: "Not for real maintenance." })).toBeVisible();
  await expect(page.getByRole("region", { name: section, exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: "Possible causes of high oil temperature" })).toBeVisible();
});

test("knowledge: an example question searches at once", async ({ page }) => {
  await signIn(page, OPERATOR.email, "/knowledge");
  await page.getByRole("button", { name: "How do I find an air leak?" }).click();
  await expect(page.getByLabel("Question")).toHaveValue("How do I find an air leak?");
  await expect(page.getByRole("region", { name: "Search results" }).getByRole("listitem").first()).toBeVisible();
});

test("knowledge: no matching passage gives no answer, and a too-short question is refused", async ({ page }) => {
  await signIn(page, OPERATOR.email, "/knowledge");

  await page.getByLabel("Question").fill("ab");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByText("Write at least 3 characters.")).toBeVisible();

  await ask(page, "zebra giraffe penguin");
  await expect(page.getByText("No answer in the documents")).toBeVisible();
  await expect(page.getByText("No passage shares a word with the question.")).toBeVisible();
});

test("knowledge: the restricted document is for engineers, and hidden from operators", async ({ page, browser }) => {
  await signIn(page, ENGINEER.email, "/knowledge");
  const documents = page.getByRole("list", { name: "Documents" });
  await expect(documents.getByRole("listitem")).toHaveCount(7);
  await documents.getByRole("link", { name: /Routine maintenance.*Engineers and admins/ }).click();
  const title = page.getByRole("heading", { level: 1, name: "Routine maintenance" });
  await expect(title).toBeVisible();
  await expect(page.locator("header").filter({ has: title }).getByText("Engineers and admins")).toBeVisible();
  await expect(page.getByRole("region", { name: "Every year" })).toBeVisible();

  const operator = await browser.newPage();
  try {
    await signIn(operator, OPERATOR.email, "/knowledge/DOC-07");
    await expect(operator.getByText("Document not found")).toBeVisible();
    await operator.goto("/knowledge");
    const { passages } = await ask(operator, "change the oil filter every year");
    await expect(operator.getByRole("region", { name: "Search results" }).getByRole("listitem").first()).toBeVisible();
    // Other documents mention "(see DOC-07)" in their text; no result may come from it.
    const sources = passages.map((p) => p.document_id);
    expect(sources).toContain("DOC-03");
    expect(sources).not.toContain("DOC-07");
  } finally {
    await operator.close();
  }
});
