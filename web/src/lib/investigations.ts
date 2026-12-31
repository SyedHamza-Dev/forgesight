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

/** The page anchor of an evidence item, which citations link to. */
export function evidenceAnchor(id: string): string {
  return `evidence-${id}`;
}

/**
 * One short line for an evidence text (backend: investigations/collector.py); the full text is one
 * click away. A text this does not know keeps its first clause, without what stands in brackets.
 */
export function evidenceLine(text: string): string {
  const earlier = /^Earlier alert from the .+, raised (\S+) (\S+) UTC, (\d+) minutes\.$/.exec(text);
  if (earlier) {
    const at = `${earlier[1]}T${earlier[2]}Z`;
    return `Earlier alert, ${formatDay(at, { year: false })}, ${formatClock(at)}, ${earlier[3]} minutes`;
  }
  const alert = /^Alert from the ([^(]+?) \(.*Peak score ([\d.]+), threshold ([\d.]+)\.$/.exec(text);
  if (alert) {
    return `${alert[1][0].toUpperCase()}${alert[1].slice(1)}: peak score ${alert[2]}, threshold ${alert[3]}`;
  }
  const frozen = /^Longest stretch with every analog value unchanged: (\d+) minutes\.$/.exec(text);
  if (frozen) return `Longest stretch without any change: ${frozen[1]} minutes`;
  return text
    .replace(/\s*\([^)]*\)/g, "")
    .split(/;|\. (?=[A-Z])/)[0]
    .replace(/\.$/, "");
}

/**
 * A generated sentence without what the page already shows around it: "Possible:" and "Unknown:"
 * stand in the headings, and IDs such as "(P4)" in the links after the sentence.
 */
export function tidySentence(text: string): string {
  const plain = text
    .replace(/^(possible|unknown)\s*:\s*/i, "")
    .replace(/\s*\((?:[A-Z]\d+(?:,\s*| and )?)+\)/g, "")
    .trim();
  return plain ? plain[0].toUpperCase() + plain.slice(1) : text;
}
