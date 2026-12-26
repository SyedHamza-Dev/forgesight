import type { Role } from "@/lib/types";

/** Badge tone for each role. Kept out of client modules so server pages can import it. */
export const ROLE_TONE: Record<Role, "brand" | "info" | "neutral"> = {
  admin: "brand",
  engineer: "info",
  operator: "neutral",
};
