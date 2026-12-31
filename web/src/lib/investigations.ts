/** Labels and small text helpers for investigations and their explanations (docs/plans/m5.md). */

import { formatClock, formatDay } from "@/components/timestamp";
import type { ExplanationStatus } from "@/lib/types";

export const EXPLANATION_STATUS: Record<
  ExplanationStatus,
  { short: string; tone: "neutral" | "info" | "generated" | "warning" }
> = {
  pending: { short: "Explanation waiting", tone: "neutral" },
  running: { short: "Explanation being written", tone: "info" },
  done: { short: "Explained", tone: "generated" },
  failed: { short: "No explanation", tone: "warning" },
};

/** "14 Jul, 02:30, 55 minutes, rule baseline", from the collector's sentence (backend: investigations/collector.py). */
export function earlierAlert(text: string): string {
  const found = /^Earlier alert from the (.+), raised (\S+) (\S+) UTC, (\d+) minutes\.$/.exec(text);
  if (!found) return text;
  const at = `${found[2]}T${found[3]}Z`;
  return `${formatDay(at, { year: false })}, ${formatClock(at)}, ${found[4]} minutes, ${found[1]}`;
}
