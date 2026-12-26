"use client";

import { loginUrl } from "@/lib/login-url";
import { CSRF_COOKIE } from "@/lib/types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly requestId: string | null,
  ) {
    super(message);
  }
}

function readCookie(name: string): string | null {
  const match = document.cookie.split("; ").find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

function detailOf(body: unknown, status: number): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === "string") return detail;
  if (status === 422) return "Some fields are not valid.";
  return `The request failed (${status}).`;
}

/**
 * Calls the API through the same-origin /api proxy. Adds the CSRF token to requests that
 * change state. A 401 outside sign-in means the session ended: go to sign-in and come back.
 */
export async function api<T>(
  path: string,
  { method = "GET", body }: { method?: string; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (method !== "GET") {
    const csrf = readCookie(CSRF_COOKIE);
    if (csrf) headers["x-csrf-token"] = csrf;
  }

  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError(0, "Cannot reach the server. Check your connection and try again.", null);
  }

  const requestId = response.headers.get("x-request-id");
  if (response.status === 401 && path !== "/auth/login") {
    window.location.assign(loginUrl(window.location.pathname + window.location.search, { expired: true }));
    throw new ApiError(401, "Your session ended.", requestId);
  }
  if (response.status === 204) return undefined as T;
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, detailOf(data, response.status), requestId);
  return data as T;
}
