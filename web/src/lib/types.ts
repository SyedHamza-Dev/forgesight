export type Role = "operator" | "engineer" | "admin";

/** As returned by GET /auth/me. */
export type User = {
  id: number;
  email: string;
  display_name: string;
  role: Role;
};

export const SESSION_COOKIE = "forgesight_session";
export const CSRF_COOKIE = "forgesight_csrf";
