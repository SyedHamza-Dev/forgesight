import { expect, test } from "@playwright/test";

import { ADMIN, apiStatus, signIn } from "./helpers";

test("security: every answer says who may show it and what it may load", async ({ page, request }) => {
  await signIn(page, ADMIN.email);
  // A page, the sign-in page, a wrong address and an answer of the API.
  for (const path of ["/", "/login", "/no-such-page", "/api/auth/me"]) {
    const headers = (await page.request.get(path)).headers();
    expect(headers["content-security-policy"] ?? "none", path).toContain("frame-ancestors 'none'");
    expect(headers["content-security-policy"], path).not.toContain("unsafe-eval");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["x-powered-by"], path).toBeUndefined();
  }
  // Also for whoever is not signed in and is sent to the sign-in page.
  const away = await request.get("/alerts", { maxRedirects: 0 });
  expect(away.status()).toBe(307);
  expect(away.headers()["content-security-policy"]).toContain("frame-ancestors 'none'");
});

test("security: the pages need nothing the policy forbids", async ({ page }) => {
  const refused: string[] = [];
  page.on("console", (message) => {
    if (/content security policy/i.test(message.text())) refused.push(message.text());
  });
  await signIn(page, ADMIN.email);
  for (const path of ["/machines/compressor-001", "/alerts", "/tickets", "/knowledge", "/admin/users", "/admin/audit"]) {
    await page.goto(path);
    await page.getByRole("heading", { level: 1 }).waitFor();
  }
  expect(refused).toEqual([]);
  // And it is in force: a script from elsewhere does not load.
  await page.evaluate(() => {
    const script = document.createElement("script");
    script.src = "http://127.0.0.1:9/elsewhere.js";
    document.head.append(script);
  });
  await expect.poll(() => refused.length).toBeGreaterThan(0);
});

test("security: what is not for browsers is closed, however it is written", async ({ page }) => {
  await signIn(page, ADMIN.email);
  for (const path of ["/docs", "/docs/oauth2-redirect", "/redoc", "/openapi.json", "/health", "/%64ocs", "/health/"]) {
    expect(await apiStatus(page, path), path).toBe(404);
  }
  expect(await apiStatus(page, "/ingest/events", "POST", { events: [] })).toBe(404);
  expect(await apiStatus(page, "/auth/me")).toBe(200);
});
