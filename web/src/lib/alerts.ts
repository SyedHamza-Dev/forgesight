/**
 * Labels for alerts and the detection features (backend/app/modules/detection/features.py,
 * docs/ml/evaluation-protocol.md).
 */

import type { AlertStatus, Detector, Outcome } from "@/lib/types";

export const DETECTORS: Record<Detector, { label: string; description: string }> = {
  rule_baseline: {
    label: "Rule baseline",
    description: "How far the most extreme feature lies outside its February range, in range widths.",
  },
  isolation_forest: {
    label: "Isolation Forest",
    description: "How easily a window is told apart from February's windows; higher is more unusual.",
  },
};

export const STATUS: Record<AlertStatus, { label: string; tone: "warning" | "info" | "neutral" }> = {
  new: { label: "New", tone: "warning" },
  acknowledged: { label: "Acknowledged", tone: "info" },
  resolved: { label: "Resolved", tone: "neutral" },
};

export const OUTCOMES: Record<Outcome, { label: string; description: string }> = {
  fault_found: { label: "Fault found", description: "An inspection found a fault." },
  no_fault_found: { label: "No fault found", description: "An inspection found nothing wrong." },
  inconclusive: { label: "Inconclusive", description: "Not enough information to decide." },
};

export const NOT_A_DIAGNOSIS =
  "An alert means the readings were unusual compared with February. It is a reason to look, not a confirmed fault.";

type Feature = { label: string; unit: string; digits: number; percent?: boolean };

export const FEATURES: Record<string, Feature> = {
  tp2_mean: { label: "TP2, average", unit: "bar", digits: 2 },
  tp2_max: { label: "TP2, highest", unit: "bar", digits: 2 },
  tp3_mean: { label: "TP3, average", unit: "bar", digits: 2 },
  h1_mean: { label: "H1, average", unit: "bar", digits: 2 },
  dv_pressure_max: { label: "DV pressure, highest", unit: "bar", digits: 2 },
  reservoirs_mean: { label: "Reservoirs, average", unit: "bar", digits: 2 },
  reservoirs_min: { label: "Reservoirs, lowest", unit: "bar", digits: 2 },
  motor_current_mean: { label: "Motor current, average", unit: "A", digits: 2 },
  motor_current_max: { label: "Motor current, highest", unit: "A", digits: 2 },
  oil_temperature_mean: { label: "Oil temperature, average", unit: "°C", digits: 1 },
  oil_temperature_max: { label: "Oil temperature, highest", unit: "°C", digits: 1 },
  comp_fraction: { label: "Time with COMP active", unit: "%", digits: 0, percent: true },
  dv_electric_fraction: { label: "Time under load (DV electric)", unit: "%", digits: 0, percent: true },
  towers_fraction: { label: "Time on tower two", unit: "%", digits: 0, percent: true },
  mpg_fraction: { label: "Time with MPG active", unit: "%", digits: 0, percent: true },
  lps_fraction: { label: "Time with LPS active", unit: "%", digits: 0, percent: true },
  pressure_switch_fraction: { label: "Time with pressure switch active", unit: "%", digits: 0, percent: true },
  load_fraction_1h: { label: "Time under load, last hour", unit: "%", digits: 0, percent: true },
  load_starts_per_hour: { label: "Load starts per hour, last hour", unit: "/h", digits: 1 },
  idle_pressure_slope: { label: "Pressure change while idle, last hour", unit: "bar/min", digits: 3 },
};

/** A feature value with its unit; fractions are shown as percentages. */
export function formatFeature(name: string, value: number): string {
  const feature = FEATURES[name];
  if (!feature) return String(value);
  const shown = feature.percent ? value * 100 : value;
  return `${shown.toFixed(feature.digits)} ${feature.unit}`;
}

export function featureLabel(name: string): string {
  return FEATURES[name]?.label ?? name;
}

/** "1 h 25 min", "40 min". */
export function formatDuration(from: string, to: string): string {
  const minutes = Math.round((Date.parse(to) - Date.parse(from)) / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}
