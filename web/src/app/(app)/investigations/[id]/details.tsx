import { CircleCheck, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

import { formatValue } from "@/components/charts/format";
import { Fold } from "@/components/fold";
import { When } from "@/components/timestamp";
import { tidySentence } from "@/lib/ai-text";
import { earlierAlert } from "@/lib/investigations";
import type { EvidencePackage, ExplainedItem, Explanation } from "@/lib/types";
import { cn } from "@/lib/utils";

import { PassageSource, readable } from "./sources";

const counted = (n: number, one: string, many: string) => `${n || "no"} ${n === 1 ? one : many}`;

function Group({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-2">
      <div className="flex items-baseline justify-between gap-4">
        <h3 className="font-medium">{title}</h3>
        {note}
      </div>
      {children}
    </section>
  );
}

function Dot({ unusual }: { unusual: boolean }) {
  return (
    <span className={cn("mt-1.25 size-2 shrink-0 rounded-full", unusual ? "bg-warning" : "bg-border-strong")} aria-hidden />
  );
}

/** The evidence package as code collected it, and as the AI was given it. */
export function AllEvidence({ evidence, modelVersion }: { evidence: EvidencePackage; modelVersion: string | null }) {
  const { alert, facts, history, passages, data_quality: quality, missing, search } = evidence;
  return (
    <Fold
      title="All the evidence"
      summary={`${counted(facts.length, "measured fact", "measured facts")}, ${counted(history.length, "earlier alert", "earlier alerts")}, ${counted(passages.length, "passage from the documents", "passages from the documents")}, and the detector's score`}
    >
      <div className="grid gap-x-12 gap-y-7 text-meta lg:grid-cols-2">
        <div className="space-y-7">
          <Group
            title="Observed facts"
            note={
              <span className="flex gap-1.5 text-xs text-muted-foreground">
                <Dot unusual /> Outside February&rsquo;s range
              </span>
            }
          >
            <ul className="space-y-2">
              {facts.map((fact) => (
                <li key={fact.id} className="flex gap-2.5">
                  {/* The list of features says it about itself. */}
                  <Dot unusual={fact.outside_february || fact.text.includes("were outside February's range")} />
                  <span className="min-w-0">{readable(fact.text)}</span>
                </li>
              ))}
            </ul>
          </Group>
          <Group title="Earlier alerts">
            {history.length ? (
              <ul className="space-y-1">
                {history.map((earlier) => (
                  <li key={earlier.id}>{earlierAlert(earlier.text)}</li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">None in the 7 days before.</p>
            )}
          </Group>
          <Group title="Data quality">
            <ul className="space-y-1.5">
              {quality.map((q) => (
                <li key={q.id} className="flex gap-2.5">
                  {q.problem ? (
                    <TriangleAlert className="mt-px size-4 shrink-0 text-warning-text" aria-label="Problem" />
                  ) : (
                    <CircleCheck className="mt-px size-4 shrink-0 text-ok" aria-label="Fine" />
                  )}
                  {q.text}
                </li>
              ))}
            </ul>
          </Group>
          <Group title="Missing evidence">
            {missing.length ? (
              <ul className="space-y-1.5">
                {missing.map((m) => (
                  <li key={m}>{readable(m)}</li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">Nothing is missing.</p>
            )}
          </Group>
        </div>
        <div className="space-y-7">
          <Group title="Documents">
            {passages.length ? (
              <ul className="space-y-1">
                {passages.map((p) => (
                  <li key={p.id}>
                    <PassageSource passage={p} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground">None was collected; see what is missing.</p>
            )}
            {search ? (
              <p className="text-xs text-muted-foreground">
                Found by meaning, with {search.model}, similarity{" "}
                <span className="numeric">{formatValue(search.threshold, 2)}</span> or more, in documents every role may
                read. Asked: {search.questions.join(" ")}
              </p>
            ) : null}
          </Group>
          <Group title="Model estimate">
            <p>{readable(alert.text)}</p>
            <p className="text-xs text-muted-foreground">
              Scores are computed by code{modelVersion ? ` with ${modelVersion}` : ""} from the readings. They are
              estimates, not measurements.
            </p>
          </Group>
        </div>
      </div>
    </Fold>
  );
}

function Said({ title, items }: { title: string; items: ExplainedItem[] }) {
  if (items.length === 0) return null;
  return (
    <Group title={title}>
      <ul className="list-disc space-y-1.5 pl-4 marker:text-generated">
        {items.map((item, i) => (
          <li key={i}>{tidySentence(item.text)}</li>
        ))}
      </ul>
    </Group>
  );
}

/** What else the AI wrote, and what code did with its answer. */
export function HowItGotHere({ explanation }: { explanation: Explanation }) {
  const { summary, missing, dropped, model, prompt_version: prompt, finished_at: finished } = explanation;
  return (
    <Fold
      title="How the AI got there"
      summary={`Its summary, what it calls unknown, and ${dropped ? `why ${counted(dropped, "sentence is", "sentences are")} not shown` : "how code checked it"}`}
    >
      <div className="grid gap-x-12 gap-y-7 text-meta lg:grid-cols-2">
        <Said title="Its summary of the evidence" items={summary} />
        <div className="space-y-7">
          <Said title="What it calls unknown" items={missing} />
          <Group title="How code checked it">
            <p>
              Code removes sentences that cite nothing, cite unknown evidence, suggest a check without a document, or
              claim certainty:{" "}
              {dropped === 0
                ? "every sentence passed."
                : dropped === 1
                  ? "1 sentence failed and is not shown."
                  : `${dropped} sentences failed and are not shown.`}
            </p>
            <p className="text-xs text-muted-foreground">
              Written by {model} (prompt {prompt})
              {finished ? (
                <>
                  , <When value={finished} />
                </>
              ) : null}
              . AI text, not verified.
            </p>
          </Group>
        </div>
      </div>
    </Fold>
  );
}
