export type Role = "operator" | "engineer" | "admin";

/** As returned by GET /auth/me. */
export type User = {
  id: number;
  email: string;
  display_name: string;
  role: Role;
  /** The whole app is a read-only demonstration: offer nothing that changes something. */
  read_only: boolean;
};

/** As returned by GET /admin/users. */
export type ManagedUser = Omit<User, "read_only"> & {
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
  /** A bucket without readings has count 0 and null for the rest: a gap in the data. */
  buckets: {
    time: string;
    count: number;
    readings: Record<string, BucketStats> | null;
    /** Share of the bucket's readings with the signal active, 0 to 1. */
    signals: Record<string, number> | null;
  }[];
};

export type Detector = "rule_baseline" | "isolation_forest";
export type AlertStatus = "new" | "acknowledged" | "resolved";
export type Outcome = "fault_found" | "no_fault_found" | "inconclusive";
/** Under load too much, oil too hot, tank pressure too low: all compared with February. */
export type Unusual = "load" | "oil" | "tank";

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
  /** What was outside February's range; null when the model's limits are unavailable. */
  unusual: Unusual[] | null;
};

/** As returned by GET /detection/february: what the detectors learned as normal. */
export type February = {
  load_share_median: number;
  load_share_high: number;
  oil_max_high_c: number;
  reservoirs_min_low_bar: number;
};

/** As returned by GET /overview: counts over the machines the user may see. */
export type Overview = {
  readings_checked: number;
  /** Dataset times; null before anything was checked. */
  checked_from: string | null;
  checked_to: string | null;
  alerts: Record<AlertStatus, number>;
  active_alerts: number;
  investigations: number;
  tickets: Record<TicketStatus, number>;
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
    /** The last ten minutes or more without readings that led up to the alert. */
    silence_before: { start: string; end: string } | null;
    february: February | null;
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

/** One piece of evidence; the ID is what an explanation cites (A1, F1, H1, Q1, P1, ...). */
export type EvidenceItem = { id: string; text: string };

/** Collected by code when the investigation started; it never changes. */
export type EvidencePackage = {
  alert: EvidenceItem;
  facts: (EvidenceItem & { outside_february: boolean })[];
  history: EvidenceItem[];
  data_quality: (EvidenceItem & { problem: boolean })[];
  passages: (EvidenceItem & {
    passage_id: number;
    document_id: string;
    title: string;
    label: string;
    section: string;
    score: number;
  })[];
  /** Null when search by meaning was unavailable. */
  search: { model: string; threshold: number; questions: string[] } | null;
  missing: string[];
  /** IDs code marked as important: the alert, and facts or data problems it flagged. */
  required: string[];
};

export type ExplanationStatus = "pending" | "running" | "done" | "failed";
export type ExplainedItem = { text: string; evidence: string[] };

/** Written by a language model; only the sentences that passed code's checks. */
export type Explanation = {
  status: ExplanationStatus;
  model: string | null;
  prompt_version: string | null;
  finished_at: string | null;
  summary: ExplainedItem[];
  hypotheses: ExplainedItem[];
  checks: ExplainedItem[];
  missing: ExplainedItem[];
  /** Sentences that failed a check and are not shown. */
  dropped: number;
  failure: string | null;
};

/** As returned by GET /investigations/{id}. */
export type Investigation = {
  id: number;
  alert_id: number;
  machine_id: string;
  created_at: string;
  created_by: string;
  package: EvidencePackage;
  explanation: Explanation;
};

/** As returned by GET /investigations?alert_id=. */
export type InvestigationSummary = {
  id: number;
  created_at: string;
  created_by: string;
  explanation_status: ExplanationStatus;
};

export type TicketStatus = "open" | "in_progress" | "done" | "cancelled";
export type TicketPriority = "low" | "medium" | "high";

/** As returned by GET /tickets. */
export type TicketSummary = {
  id: number;
  investigation_id: number;
  machine_id: string;
  title: string;
  priority: TicketPriority;
  status: TicketStatus;
  created_at: string;
  created_by: string;
};

export type TicketChange = { changed_at: string; changed_by: string } & (
  | { field: "status"; old: TicketStatus; new: TicketStatus }
  | { field: "priority"; old: TicketPriority; new: TicketPriority }
);

/** As returned by GET /tickets/{id}. */
export type Ticket = TicketSummary & {
  note: string;
  /** Newest first. */
  history: TicketChange[];
};

export const ROLES = ["operator", "engineer", "admin"] as const satisfies readonly Role[];

export const SESSION_COOKIE = "forgesight_session";
export const CSRF_COOKIE = "forgesight_csrf";
