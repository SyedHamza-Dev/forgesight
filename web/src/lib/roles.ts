import type { Role } from "@/lib/types";

/** One line per role, from docs/security/access-control.md. */
export const ROLE_SUMMARY: Record<Role, string> = {
  operator: "Views assigned machines and acknowledges alerts.",
  engineer: "Also resolves alerts, runs investigations and manages tickets.",
  admin: "Sees every machine and manages users, roles and the audit log.",
};
