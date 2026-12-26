export type Role = "operator" | "engineer" | "admin";

/** As returned by GET /auth/me. */
export type User = {
  id: number;
  email: string;
  display_name: string;
  role: Role;
};

/** As returned by GET /admin/users. */
export type ManagedUser = User & {
  is_active: boolean;
  machine_ids: string[];
};

/** As returned by GET /admin/machines. */
export type Machine = {
  id: string;
  name: string;
};

export const ROLES = ["operator", "engineer", "admin"] as const satisfies readonly Role[];

export const SESSION_COOKIE = "forgesight_session";
export const CSRF_COOKIE = "forgesight_csrf";
