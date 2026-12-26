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

/** As returned by GET /machines: only machines the user may see. */
export type MachineSummary = Machine & {
  last_received_at: string | null;
  stale: boolean;
};

/** As returned by GET /machines/{id}/latest. Times are ISO 8601 in UTC. */
export type LatestReading = {
  machine_id: string;
  replay_run_id: string;
  /** Dataset time of the reading (2020). */
  event_time: string;
  /** When the reading reached ForgeSight. Freshness is based on this. */
  received_at: string;
  stale: boolean;
  readings: Record<string, number>;
  signals: Record<string, boolean>;
};

export type BucketStats = { min: number; max: number; avg: number };

/** As returned by GET /machines/{id}/series. Bucket times are dataset times (2020). */
export type SeriesResponse = {
  machine_id: string;
  replay_run_id: string;
  start: string;
  end: string;
  bucket_seconds: number;
  /** A bucket without readings has count 0 and readings null: a gap in the data. */
  buckets: { time: string; count: number; readings: Record<string, BucketStats> | null }[];
};

export const ROLES = ["operator", "engineer", "admin"] as const satisfies readonly Role[];

export const SESSION_COOKIE = "forgesight_session";
export const CSRF_COOKIE = "forgesight_csrf";
