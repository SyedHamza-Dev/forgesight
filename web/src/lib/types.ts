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

export type Detector = "rule_baseline" | "isolation_forest";
export type AlertStatus = "new" | "acknowledged" | "resolved";
export type Outcome = "fault_found" | "no_fault_found" | "inconclusive";

/** As returned by GET /alerts. started_at, raised_at, ended_at and cleared_at are dataset times. */
export type AlertSummary = {
  id: number;
  machine_id: string;
  replay_run_id: string;
  model_version: string;
  detector: Detector;
  threshold: number;
  started_at: string;
  raised_at: string;
  ended_at: string;
  cleared_at: string | null;
  /** Not cleared yet. */
  active: boolean;
  peak_score: number;
  status: AlertStatus;
};

/** As returned by GET /alerts/{id}. Review times are wall-clock times. */
export type AlertDetail = AlertSummary & {
  review: {
    acknowledged_at: string | null;
    acknowledged_by: string | null;
    resolved_at: string | null;
    resolved_by: string | null;
    outcome: Outcome | null;
    note: string | null;
  };
  thresholds: Partial<Record<Detector, number>>;
  windows: { window_start: string; rule_score: number; forest_score: number | null }[];
  peak_window: {
    window_start: string;
    features: Record<string, number | null>;
    /** Null when the model's limits are not available to the API. */
    outside_envelope: { feature: string; value: number; low: number; high: number }[] | null;
  } | null;
  /** Measured over the alert (first to last high window); null without stored readings. */
  facts: {
    readings: number;
    load_share: number;
    motor_on_share: number;
    oil_max_c: number;
    reservoirs_min_bar: number;
    february: {
      load_share_median: number;
      load_share_high: number;
      oil_max_high_c: number;
      reservoirs_min_low_bar: number;
    } | null;
  } | null;
};

export type Audience = "all" | "engineer";

/** As returned by GET /knowledge/documents: only documents the user's role may read. */
export type DocumentSummary = {
  id: string;
  title: string;
  version: number;
  audience: Audience;
  label: string;
  imported_at: string;
  passages: number;
  /** Passages with a vector, so search by meaning can find them. */
  embedded: number;
};

/** As returned by GET /knowledge/documents/{id}. */
export type DocumentDetail = Omit<DocumentSummary, "passages" | "embedded"> & {
  passages: { position: number; section: string; text: string }[];
};

/** As returned by POST /knowledge/search. */
export type SearchAnswer = {
  method: "embedding" | "keyword";
  model: string | null;
  /** Passages below this similarity are left out (search by meaning only). */
  threshold: number | null;
  insufficient_evidence: boolean;
  /** Set when search fell back to keywords. */
  notice: string | null;
  passages: { document_id: string; title: string; label: string; section: string; text: string; score: number }[];
};

export const ROLES =["operator", "engineer", "admin"] as const satisfies readonly Role[];

export const SESSION_COOKIE = "forgesight_session";
export const CSRF_COOKIE = "forgesight_csrf";
