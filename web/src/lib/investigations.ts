/** Labels for investigations and their explanations (docs/plans/m5.md). */

import type { Explanation, ExplanationStatus } from "@/lib/types";

export const EXPLANATION_STATUS: Record<
  ExplanationStatus,
  { short: string; tone: "neutral" | "info" | "generated" | "warning" }
> = {
  pending: { short: "Explanation waiting", tone: "neutral" },
  running: { short: "Explanation being written", tone: "info" },
  done: { short: "Explained", tone: "generated" },
  failed: { short: "No explanation", tone: "warning" },
};

export const EXPLANATION_SECTIONS: {
  key: keyof Pick<Explanation, "summary" | "hypotheses" | "checks" | "missing">;
  title: string;
}[] = [
  { key: "summary", title: "What was observed" },
  { key: "hypotheses", title: "Possible explanations" },
  { key: "checks", title: "What could be checked" },
  { key: "missing", title: "What is not known" },
];

/** The page anchor of an evidence item, which citations link to. */
export function evidenceAnchor(id: string): string {
  return `evidence-${id}`;
}
