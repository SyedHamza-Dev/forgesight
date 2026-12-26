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

/**
 * The signed-in user, checked against the API on every request. Not cached across
 * requests, so a role change or a disabled account takes effect on the next navigation.
 * The API remains the authority: this only decides what to render.
 */
export const getCurrentUser = cache(async (): Promise<User> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const path = (await headers()).get("x-forgesight-path") ?? "/";
  if (!token) redirect(loginUrl(path));

  let response: Response;
  try {
    response = await fetch(`${BACKEND_URL}/auth/me`, {
      headers: { cookie: `${SESSION_COOKIE}=${token}` },
      cache: "no-store",
    });
  } catch {
    throw new BackendUnavailable();
  }
  if (response.status === 401) redirect(loginUrl(path, { expired: true }));
  if (!response.ok) throw new BackendUnavailable(response.status);
  return (await response.json()) as User;
});
