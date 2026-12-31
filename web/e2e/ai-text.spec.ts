import { expect, test } from "@playwright/test";

import { ideasIn, tidySentence } from "../src/lib/ai-text";

// Sentences llama3.2:3b wrote (docs/ml/investigation-dev.json, -test.json) and what the page makes of them.
const REASONS: [sentence: string, ...ideas: string[]][] = [
  ["Possible: The compressor is under load continuously, possibly due to a leak or valve fault (P1, P4).", "Leak or valve fault"],
  ["Possible: the compressor is under load due to a heavy demand for air from the train.", "Heavy demand for air from the train"],
  ["Possible cause: Air leak.", "Air leak"],
  ["The compressor may have a dirty or blocked oil cooler.", "Dirty or blocked oil cooler"],
  ["The compressor may be experiencing an air leak, as it runs under load more often or for longer than usual.", "Air leak"],
  [
    "Possible causes: The compressor runs under load much longer than usual, for example because of an air leak (see DOC-02).",
    "Air leak",
  ],
  [
    "Possible causes of the alert include an air leak, dirty or blocked oil cooler, low oil level, or poor airflow around the compressor.",
    "Air leak",
    "Dirty or blocked oil cooler",
    "Low oil level",
    "Poor airflow around the compressor",
  ],
  // Nothing to shorten.
  ["The oil cooler may be dirty or blocked.", "The oil cooler may be dirty or blocked"],
  ["The compressor may have been under load for a long time.", "The compressor may have been under load for a long time"],
  [
    "The compressor may have an air leak or be under load for an extended period.",
    "The compressor may have an air leak or be under load for an extended period",
  ],
];

test("a possible reason is shortened to what is particular about it", () => {
  for (const [sentence, ...ideas] of REASONS) expect(ideasIn(sentence).ideas, sentence).toEqual(ideas);
  expect(ideasIn("Possible causes of high oil temperature: hot day.").about).toBe("High oil temperature");
});

test("a sentence that denies something is never shortened", () => {
  // Made up: "Leak" alone would say the opposite.
  expect(ideasIn("Possible: The high load is not due to a leak.").ideas).toEqual(["The high load is not due to a leak"]);
  expect(ideasIn("The compressor doesn't run long because of a leak.").ideas).toEqual([
    "The compressor doesn't run long because of a leak",
  ]);
});

test("IDs of the evidence are left out of a sentence", () => {
  expect(tidySentence("Unknown: what caused it (F1, F4 and P2).")).toBe("What caused it.");
});
