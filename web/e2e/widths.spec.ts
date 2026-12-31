import { type Page, expect, test } from "@playwright/test";

import type { AlertSummary, InvestigationSummary, TicketSummary } from "../src/lib/types";
import { e2eServer } from "./backend";
import { ADMIN, apiCall, signIn } from "./helpers";

// Files run in name order, so this one runs last: by then every list has entries.
const WIDTHS = [360, 820, 1024, 1280, 1920];

/** Texts that lie on each other or stand one word per line, and a page that scrolls sideways. Runs in the page. */
function layoutProblems(): string[] {
  type Box = { left: number; right: number; top: number; bottom: number };
  const both = (a: Box, b: Box): Box => ({
    left: Math.max(a.left, b.left),
    right: Math.min(a.right, b.right),
    top: Math.max(a.top, b.top),
    bottom: Math.min(a.bottom, b.bottom),
  });
  const problems = new Set<string>();
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth) problems.add(`${root.scrollWidth - root.clientWidth} px too wide`);

  const texts: { text: string; element: Element; boxes: Box[] }[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const text = walker.currentNode.textContent?.trim() ?? "";
    const element = walker.currentNode.parentElement;
    if (!text || !element?.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const range = document.createRange();
    range.selectNodeContents(walker.currentNode);
    let boxes: Box[] = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
    const lines = new Set(boxes.map((b) => Math.round(b.top))).size;
    const words = text.split(/\s+/).length;
    if (words >= 4 && lines >= 3 && lines >= words - 1) problems.add(`"${text}" stands on ${lines} lines`);
    // What a scrolling or truncating element hides cannot lie on anything; what floats is meant to.
    let floats = false;
    for (let parent: Element | null = element; parent; parent = parent.parentElement) {
      const style = getComputedStyle(parent);
      floats ||= style.position === "fixed" || style.position === "sticky";
      if (style.overflowX !== "visible") {
        const clip = parent.getBoundingClientRect();
        boxes = boxes.map((b) => both(b, clip));
      }
    }
    if (!floats) texts.push({ text, element, boxes });
  }
  texts.forEach((a, i) => {
    for (const b of texts.slice(i + 1)) {
      if (a.element === b.element) continue;
      const shared = a.boxes.flatMap((x) => b.boxes.map((y) => both(x, y)));
      if (shared.some((s) => s.right - s.left > 2 && s.bottom - s.top > 5)) problems.add(`"${a.text}" lies on "${b.text}"`);
    }
  });
  return [...problems];
}

async function check(page: Page, path: string, { unfold = false } = {}) {
  await page.goto(path);
  await page.getByRole("heading", { level: 1 }).waitFor();
  if (unfold) await page.evaluate(() => document.querySelectorAll("details").forEach((d) => (d.open = true)));
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    // Polled, because charts draw again after the size changed.
    await expect.poll(() => page.evaluate(layoutProblems), { message: `${path} at ${width} px` }).toEqual([]);
  }
}

test("no page breaks on a phone, a tablet, a laptop or a large screen", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await check(page, "/login");
  await signIn(page, ADMIN.email);
  const [alert] = (await apiCall(page, "/alerts?status=resolved")).json as AlertSummary[];
  const [ticket] = (await apiCall(page, "/tickets")).json as TicketSummary[];
  for (const path of [
    "/",
    "/machines",
    "/machines/compressor-001",
    "/machines/compressor-001?range=7d",
    "/alerts",
    `/alerts/${alert.id}`,
    `/investigations/${ticket.investigation_id}`,
    "/tickets",
    `/tickets/${ticket.id}`,
    "/knowledge",
    "/knowledge/DOC-02",
    "/admin/users",
    "/admin/audit",
  ]) {
    await check(page, path);
  }
  await check(page, `/alerts/${alert.id}`, { unfold: true });
  // The one with document passages, and with everything opened.
  const [other] = (await apiCall(page, "/alerts?status=acknowledged")).json as AlertSummary[];
  const [explained] = (await apiCall(page, `/investigations?alert_id=${other.id}`)).json as InvestigationSummary[];
  await check(page, `/investigations/${explained.id}`);
  await check(page, `/investigations/${explained.id}`, { unfold: true });
});

test("no page breaks while a leak is under way", async ({ page }) => {
  test.setTimeout(60_000);
  // The real leak of 15 July 2020, half an hour after its reported start. Its reported end is
  // still to come. Later than every other test's readings, so this test runs last.
  e2eServer("leak");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await signIn(page, ADMIN.email);
  await expect(page.getByRole("heading", { level: 1, name: "One alert is still active" })).toBeVisible();
  await expect(page.getByText("1 of 1 air leaks reported by the operator raised an alert.")).toBeVisible();
  const stage = page.getByRole("region", { name: "Air compressor (MetroPT-3)" });
  await expect(stage.getByRole("link", { name: "Alert since 14:15" })).toBeVisible();
  await expect(stage.getByText("Not filling", { exact: true })).toBeVisible();
  await check(page, "/");
  await check(page, "/machines/compressor-001");
});
