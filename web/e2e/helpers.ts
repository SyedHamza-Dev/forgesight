import type { Page } from "@playwright/test";

// Created by backend/scripts/e2e_server.py in the throwaway database.
export const PASSWORD = "e2e-password-123";
export const ADMIN = { email: "admin@example.com", name: "Ayesha Admin" };
export const OPERATOR = { email: "operator@example.com", name: "Omar Operator" };
export const ENGINEER = { email: "engineer@example.com", name: "Esha Engineer" };

export async function fillLogin(page: Page, email: string, password = PASSWORD) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Signs in and waits for the page given in `next`. */
export async function signIn(page: Page, email: string, next = "/") {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  await fillLogin(page, email);
  await page.getByRole("navigation", { name: "Main" }).waitFor();
}

/** Calls the API from the page, with the CSRF token, like the app does. Returns the status. */
export async function apiStatus(page: Page, path: string, method = "GET", body?: unknown): Promise<number> {
  return (await apiCall(page, path, method, body)).status;
}

/** Like apiStatus, and returns the JSON body too. */
export function apiCall(
  page: Page,
  path: string,
  method = "GET",
  body?: unknown,
): Promise<{ status: number; json: unknown }> {
  return page.evaluate(
    async ({ path, method, body }) => {
      const csrf = document.cookie
        .split("; ")
        .find((c) => c.startsWith("forgesight_csrf="))
        ?.split("=")[1];
      const response = await fetch(`/api${path}`, {
        method,
        headers: { "content-type": "application/json", "x-csrf-token": csrf ?? "" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return { status: response.status, json: await response.json().catch(() => null) };
    },
    { path, method, body },
  );
}
