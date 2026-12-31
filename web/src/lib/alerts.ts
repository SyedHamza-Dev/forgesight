/**
 * Labels for alerts and the detection features (backend/app/modules/detection/features.py,
 * docs/ml/evaluation-protocol.md).
 */

import { Check, CheckCheck, CircleDot, Fan, Gauge, type LucideIcon, Ruler, Thermometer, Trees } from "lucide-react";

import { fixed } from "@/lib/sensors";
import type { AlertDetail, AlertStatus, Detector, Outcome, Unusual } from "@/lib/types";

export const DETECTORS: Record<Detector, { label: string; icon: LucideIcon; description: string }> = {
  rule_baseline: {
    label: "Rule baseline",
    icon: Ruler,
    description: "Checks one value at a time: how far the strangest one is from what was normal in February.",
  },
  isolation_forest: {
    label: "Isolation Forest",
    icon: Trees,
    description: "Looks at all values together: how different they are from February. Higher is stranger.",
  },
};

/** What was unusual during an alert, in the fewest words. */
export const UNUSUAL: Record<Unusual, { label: string; icon: LucideIcon }> = {
  load: { label: "Ran long", icon: Fan },
  oil: { label: "Hot oil", icon: Thermometer },
  tank: { label: "Low tank", icon: Gauge },
};

/** "Ran long, hot oil, low tank". */
export function unusualTitle(unusual: Unusual[] | null): string {
  if (!unusual?.length) return "Unusual readings";
  const words = unusual.map((u) => UNUSUAL[u].label).join(", ").toLowerCase();
  return words[0].toUpperCase() + words.slice(1);
}

const listed = (parts: string[]) =>
  parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];

/**
 * What was outside February's range, in words, from the measured facts: a sentence for the alert
 * page, and the question an investigation tries to answer.
 */
export function alertHeadline(alert: AlertDetail): { sentence: string; question: string } {
  const { facts, unusual } = alert;
  if (!facts || !unusual) {
    const { label } = DETECTORS[alert.detector];
    return { sentence: `${label} alert`, question: `What is behind this ${label} alert?` };
  }
  if (unusual.length === 0) {
    return { sentence: "The readings were unusual together", question: "Why were the readings unusual together?" };
  }
  const [rested, rest] =
    facts.load_share >= 0.98
      ? ["never rested", "never rest"]
      : facts.load_share >= 0.6
        ? ["hardly rested", "hardly rest"]
        : ["ran longer than usual", "run longer than usual"];
  const words: Record<Unusual, [past: string, base: string]> = {
    load: [`the compressor ${rested}`, `the compressor ${rest}`],
    oil: ["the oil ran hot", "the oil run hot"],
    tank: ["the tank ran low", "the tank run low"],
  };
  const sentence = listed(unusual.map((u) => words[u][0]));
  return {
    sentence: sentence[0].toUpperCase() + sentence.slice(1),
    question: `Why did ${listed(unusual.map((u) => words[u][1]))}?`,
  };
}

/** A measured fact on a scale from zero, with February's limit. */
export type Measured = {
  key: Unusual;
  label: string;
  value: number;
  /** The value as text, already rounded. */
  shown: string;
  unit: string;
  /** Where the scale ends, above everything in the data. */
  max: number;
  /** The most it usually was in February, for the tank the least. Null when there is nothing to
   * compare with. */
  limit: { value: number; shown: string } | null;
};

export function measured(facts: NonNullable<AlertDetail["facts"]>): Measured[] {
  const feb = facts.february;
  const percent = (share: number) => String(Math.round(share * 100));
  return [
    {
      key: "load",
      label: "Time spent pumping",
      value: facts.load_share,
      shown: percent(facts.load_share),
      unit: "%",
      max: 1,
      limit: feb && { value: feb.load_share_high, shown: percent(feb.load_share_high) },
    },
    {
      key: "oil",
      label: "Hottest oil",
      value: facts.oil_max_c,
      shown: facts.oil_max_c.toFixed(1),
      unit: "°C",
      max: 100,
      limit: feb && { value: feb.oil_max_high_c, shown: feb.oil_max_high_c.toFixed(1) },
    },
    {
      key: "tank",
      label: "Lowest tank pressure",
      value: facts.reservoirs_min_bar,
      shown: facts.reservoirs_min_bar.toFixed(2),
      unit: "bar",
      max: 11,
      limit: feb && { value: feb.reservoirs_min_low_bar, shown: feb.reservoirs_min_low_bar.toFixed(2) },
    },
  ];
}

export function compare({ key, value, limit }: Measured): { outside: boolean; short: string; text: string } {
  if (!limit) return { outside: false, short: "Not compared", text: "Not compared with February" };
  if (key !== "tank" && value > limit.value) return { outside: true, short: "High", text: "Higher than in February" };
  if (key === "tank" && value < limit.value) return { outside: true, short: "Low", text: "Lower than in February" };
  return { outside: false, short: "Usual", text: "As in February" };
}

/** The review by people; whether the alert itself is still going on is shown apart. */
export const STATUS: Record<AlertStatus, { label: string; tone: "brand" | "neutral"; icon: LucideIcon }> = {
  new: { label: "New", tone: "brand", icon: CircleDot },
  acknowledged: { label: "Acknowledged", tone: "neutral", icon: Check },
  resolved: { label: "Resolved", tone: "neutral", icon: CheckCheck },
};

export const OUTCOMES: Record<Outcome, { label: string; description: string }> = {
  fault_found: { label: "Fault found", description: "An inspection found a fault." },
  no_fault_found: { label: "No fault found", description: "An inspection found nothing wrong." },
  inconclusive: { label: "Inconclusive", description: "Not enough information to decide." },
};

export const NOT_A_DIAGNOSIS = "An alert is a reason to look, not a confirmed fault.";

type Feature = { label: string; unit: string; digits: number; percent?: boolean };

/** Named so that an outsider understands, with the dataset's name for the sensor in brackets. */
export const FEATURES: Record<string, Feature> = {
  tp2_mean: { label: "Compressor pressure (TP2), average", unit: "bar", digits: 2 },
  tp2_max: { label: "Compressor pressure (TP2), highest", unit: "bar", digits: 2 },
  tp3_mean: { label: "Panel pressure (TP3), average", unit: "bar", digits: 2 },
  h1_mean: { label: "Separator pressure (H1), average", unit: "bar", digits: 2 },
  dv_pressure_max: { label: "Dryer discharge pressure (DV), highest", unit: "bar", digits: 2 },
  reservoirs_mean: { label: "Air tank pressure (Reservoirs), average", unit: "bar", digits: 2 },
  reservoirs_min: { label: "Air tank pressure (Reservoirs), lowest", unit: "bar", digits: 2 },
  motor_current_mean: { label: "Motor current, average", unit: "A", digits: 2 },
  motor_current_max: { label: "Motor current, highest", unit: "A", digits: 2 },
  oil_temperature_mean: { label: "Oil temperature, average", unit: "°C", digits: 1 },
  oil_temperature_max: { label: "Oil temperature, highest", unit: "°C", digits: 1 },
  comp_fraction: { label: "Time with the air intake closed (COMP)", unit: "%", digits: 0, percent: true },
  dv_electric_fraction: { label: "Time spent pumping (DV electric)", unit: "%", digits: 0, percent: true },
  towers_fraction: { label: "Time on the second drying tower (Towers)", unit: "%", digits: 0, percent: true },
  mpg_fraction: { label: "Time with the start-under-load signal on (MPG)", unit: "%", digits: 0, percent: true },
  lps_fraction: { label: "Time below 7 bar (LPS)", unit: "%", digits: 0, percent: true },
  pressure_switch_fraction: { label: "Time with a dryer tower discharging (Pressure switch)", unit: "%", digits: 0, percent: true },
  load_fraction_1h: { label: "Time spent pumping, last hour", unit: "%", digits: 0, percent: true },
  load_starts_per_hour: { label: "Pumping starts per hour, last hour", unit: "/h", digits: 1 },
  idle_pressure_slope: { label: "Pressure change while not pumping, last hour", unit: "bar/min", digits: 3 },
};

/** A value or a range with its unit, "8.14 to 9.84 bar"; fractions are shown as percentages. */
export function formatFeature(name: string, ...values: number[]): string {
  const feature = FEATURES[name];
  if (!feature) return values.join(" to ");
  const { percent, digits, unit } = feature;
  const shown = values.map((value) => fixed(percent ? value * 100 : value, digits)).join(" to ");
  return percent ? `${shown}%` : `${shown} ${unit}`;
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
