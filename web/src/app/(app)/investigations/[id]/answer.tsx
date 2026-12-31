import { CircleCheck } from "lucide-react";

import { When } from "@/components/timestamp";
import { OUTCOMES } from "@/lib/alerts";
import type { AlertDetail } from "@/lib/types";

/** What a person found, once the alert is resolved: the answer to the page's question. */
export function Answer({ review }: { review: AlertDetail["review"] }) {
  if (!review.resolved_at || !review.outcome) return null;
  return (
    <section aria-label="Answer" className="panel flex gap-3.5 p-5 sm:px-6">
      <CircleCheck className="mt-0.5 size-5 shrink-0 text-ok" aria-hidden />
      <div className="min-w-0 space-y-1">
        <h2 className="display text-base font-semibold">{OUTCOMES[review.outcome].label}</h2>
        <p className="max-w-[72ch] whitespace-pre-wrap">{review.note}</p>
        <p className="text-meta text-muted-foreground">
          Answered by {review.resolved_by ?? "an unknown user"}, <When value={review.resolved_at} />
        </p>
      </div>
    </section>
  );
}
