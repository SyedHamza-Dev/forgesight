import "server-only";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { loginUrl } from "@/lib/login-url";
import { SESSION_COOKIE, type User } from "@/lib/types";

const BACKEND_URL = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";

/** The API could not be reached or did not answer properly. */
export class BackendUnavailable extends Error {
  constructor(readonly status: number | null = null) {
    super(status ? `The ForgeSight API returned ${status}.` : "The ForgeSight API could not be reached.");
  }
}

/** The API refused the request for the signed-in user's role (403). */
export class Forbidden extends Error {}

/** The API found nothing the user may see at this path (404). */
export class NotFound extends Error {}

/**
 * GET from the API as the signed-in user, from a Server Component. Without a session, or
 * when the API says the session ended, this redirects to sign-in and comes back afterwards.
 * Never cached: every request is checked by the API, which stays the authority.
 */
export async function serverApi<T>(path: string): Promise<T> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const currentPath = (await headers()).get("x-forgesight-path") ?? "/";
  if (!token) redirect(loginUrl(currentPath));

  let response: Response;
  try {
    response = await fetch(`${BACKEND_URL}${path}`, {
      headers: { cookie: `${SESSION_COOKIE}=${token}` },
      cache: "no-store",
    });
  } catch {
    throw new BackendUnavailable();
  }
  if (response.status === 401) redirect(loginUrl(currentPath, { expired: true }));
  if (response.status === 403) throw new Forbidden();
  if (response.status === 404) throw new NotFound();
  if (!response.ok) throw new BackendUnavailable(response.status);
  return (await response.json()) as T;
}

/**
 * The signed-in user, checked against the API on every request (shared within one render).
 * Not cached across requests, so a role change or a disabled account takes effect on the
 * next navigation. This only decides what to render.
 */
export const getCurrentUser = cache(() => serverApi<User>("/auth/me"));
