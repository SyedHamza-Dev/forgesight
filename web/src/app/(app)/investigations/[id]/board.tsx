"use client";

import { ChevronDown, CircleCheck, CircleHelp, Loader2, Search, Sparkles, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { type ReactNode, useState } from "react";

import { formatValue } from "@/components/charts/format";
import { PassageText, sectionAnchor } from "@/components/passage-text";
import { RangeTrack, RangeVerdict } from "@/components/range-gauge";
import { When } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { type Measured, compare, featureLabel } from "@/lib/alerts";
import { evidenceAnchor, evidenceLine, tidySentence } from "@/lib/investigations";
import type { EvidencePackage, ExplainedItem, Explanation } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The evidence that is lit because someone points at it, or at a sentence that rests on it. */
type Light = {
  lit: readonly string[];
  /** Handlers for an element: while it is pointed at or focused, these IDs are lit. */
  on: (ids: readonly string[]) => {
    onPointerEnter: () => void;
    onPointerLeave: () => void;
    onFocus: () => void;
    onBlur: () => void;
  };
};

function useLight(): Light {
  const [lit, setLit] = useState<readonly string[]>([]);
  return {
    lit,
    on: (ids) => ({
      onPointerEnter: () => setLit(ids),
      onPointerLeave: () => setLit([]),
      onFocus: () => setLit(ids),
      onBlur: () => setLit([]),
    }),
  };
}

const CHIP =
  "code inline-flex h-5.5 min-w-7 shrink-0 items-center justify-center rounded-md px-1.5 text-xs transition-colors duration-200";

/** Goes to the evidence it names and opens it. */
function Cite({ id, light }: { id: string; light: Light }) {
  return (
    <a
      href={`#${evidenceAnchor(id)}`}
      aria-label={`Evidence ${id}`}
      onClick={() => document.getElementById(evidenceAnchor(id))?.querySelector("details")?.setAttribute("open", "")}
      className={cn(
        CHIP,
        "outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
        light.lit.includes(id)
          ? "bg-generated text-white"
          : "bg-generated-subtle text-generated-text hover:bg-generated hover:text-white",
      )}
    >
      {id}
    </a>
  );
}

function Sentence({
  item,
  light,
  mark,
  large = false,
}: {
  item: ExplainedItem;
  light: Light;
  mark: ReactNode;
  large?: boolean;
}) {
  const related = light.lit.length > 0 && item.evidence.some((id) => light.lit.includes(id));
  return (
    <li
      {...light.on(item.evidence)}
      className={cn(
        "-mx-3 flex gap-3.5 rounded-lg px-3 py-2 transition-colors duration-200",
        related && "bg-generated-subtle/70",
      )}
    >
      <span
        className="mt-px flex size-6 shrink-0 items-center justify-center rounded-full bg-generated-subtle text-xs font-semibold text-generated-text"
        aria-hidden
      >
        {mark}
      </span>
      <p className={cn("min-w-0 leading-6.5", large && "text-base")}>
        {tidySentence(item.text)}{" "}
        <span className="inline-flex flex-wrap gap-1 pl-0.5">
          {item.evidence.map((id) => (
            <Cite key={id} id={id} light={light} />
          ))}
        </span>
      </p>
    </li>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <h3 className="display text-base font-semibold">{title}</h3>
      {children}
    </div>
  );
}

function Written({ explanation, required, light }: { explanation: Explanation; required: string[]; light: Light }) {
  const { summary, hypotheses, checks, missing, dropped } = explanation;
  const items = [...summary, ...hypotheses, ...checks, ...missing];
  const cited = new Set(items.flatMap((i) => i.evidence));
  const uncited = required.filter((id) => !cited.has(id));
  const icon = "size-3.5";
  return (
    <>
      {items.length === 0 ? (
        <p className="text-muted-foreground">
          No sentence of the answer passed the checks. The evidence is complete without it.
        </p>
      ) : null}
      {hypotheses.length ? (
        <Part title="Possible reasons">
          <ol>
            {hypotheses.map((item, n) => (
              <Sentence key={n} item={item} light={light} mark={n + 1} large />
            ))}
          </ol>
        </Part>
      ) : null}
      {checks.length ? (
        <Part title="What to check">
          <ul>
            {checks.map((item, n) => (
              <Sentence key={n} item={item} light={light} mark={<Search className={icon} strokeWidth={2.25} />} />
            ))}
          </ul>
        </Part>
      ) : null}
      {missing.length ? (
        <Part title="Still unknown">
          <ul>
            {missing.map((item, n) => (
              <Sentence key={n} item={item} light={light} mark={<CircleHelp className={icon} strokeWidth={2.25} />} />
            ))}
          </ul>
        </Part>
      ) : null}
      {uncited.length ? (
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-lg bg-warning-subtle px-4 py-3 text-meta text-warning-text"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>
            Code marked{" "}
            {uncited.map((id, n) => (
              <span key={id}>
                {n ? ", " : null}
                <Cite id={id} light={light} />
              </span>
            ))}{" "}
            as important, but the AI does not mention {uncited.length === 1 ? "it" : "them"}.
          </p>
        </div>
      ) : null}
      {summary.length ? (
        <details className="group border-t border-generated/15 pt-4">
          <summary className="flex w-fit list-none items-center gap-1.5 rounded-md text-meta font-medium text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40 [&::-webkit-details-marker]:hidden">
            <ChevronDown
              className="size-4 -rotate-90 transition-transform duration-200 group-open:rotate-0"
              aria-hidden
            />
            How the AI sums up the evidence
          </summary>
          <ul className="pt-2">
            {summary.map((item, n) => (
              <Sentence key={n} item={item} light={light} mark={n + 1} />
            ))}
          </ul>
        </details>
      ) : null}
      <p className="text-xs text-pretty text-muted-foreground">
        Written by {explanation.model} (prompt {explanation.prompt_version})
        {explanation.finished_at ? (
          <>
            , <When value={explanation.finished_at} />
          </>
        ) : null}
        . Code removes sentences that cite nothing, cite unknown evidence, suggest a check without a document, or claim
        certainty:{" "}
        {dropped === 0
          ? "every sentence passed."
          : dropped === 1
            ? "1 sentence failed and is not shown."
            : `${dropped} sentences failed and are not shown.`}
      </p>
    </>
  );
}

function Waiting({ explanation }: { explanation: Explanation }) {
  return (
    <div className="space-y-5">
      <p className="flex items-center gap-2.5" aria-live="polite">
        <Loader2 className="size-4 shrink-0 animate-spin text-generated" aria-hidden />
        {explanation.status === "running"
          ? "Reading the evidence. On a laptop that takes a minute or two."
          : "Waiting for the worker to start. If this stays, the worker may not be running."}
      </p>
      <div className="space-y-4" aria-hidden>
        {["w-11/12", "w-4/5", "w-2/3"].map((width, i) => (
          <div key={width} className="flex gap-3.5">
            <span
              className="size-6 shrink-0 animate-pulse rounded-full bg-generated/15"
              style={{ animationDelay: `${i * 200}ms` }}
            />
            <span
              className={cn("mt-1.5 h-3 animate-pulse rounded-full bg-generated/15", width)}
              style={{ animationDelay: `${i * 200}ms` }}
            />
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">The evidence is already complete. This page updates on its own.</p>
    </div>
  );
}

function ExplanationPanel({
  explanation,
  required,
  light,
}: {
  explanation: Explanation;
  required: string[];
  light: Light;
}) {
  return (
    <section aria-label="Explanation" className="panel overflow-hidden">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-generated/15 bg-generated-subtle px-5 py-3.5 sm:px-6">
        <Sparkles className="size-4.5 text-generated" aria-hidden />
        <h2 className="font-medium text-generated-text">
          {explanation.status === "done"
            ? "Written by AI, not verified"
            : explanation.status === "failed"
              ? "No AI explanation"
              : "The AI is looking for reasons"}
        </h2>
        {explanation.status === "done" ? (
          <p className="text-meta text-generated-text/80 sm:ml-auto">Ideas to look into, not confirmed faults</p>
        ) : null}
      </header>
      <div className="space-y-6 p-5 sm:p-6">
        {explanation.status === "done" ? (
          <Written explanation={explanation} required={required} light={light} />
        ) : explanation.status === "failed" ? (
          <p>{explanation.failure} The evidence is complete without it.</p>
        ) : (
          <Waiting explanation={explanation} />
        )}
      </div>
    </section>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-0.5">
      <h3 className="px-2 text-xs font-medium text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

function Row({
  id,
  light,
  line,
  below,
  mark,
  children,
}: {
  id: string;
  light: Light;
  line: ReactNode;
  below?: ReactNode;
  mark?: ReactNode;
  /** The full text, one click away. */
  children?: ReactNode;
}) {
  const lit = light.lit.includes(id);
  const head = (
    <>
      <span className={cn(CHIP, lit ? "bg-generated text-white" : "bg-muted text-muted-foreground")}>{id}</span>
      <span className="min-w-0 flex-1 space-y-1.5 text-meta leading-5.5">
        <span className="flex items-start gap-2">
          <span className="min-w-0 flex-1">{line}</span>
          {mark}
          {children ? (
            <ChevronDown
              className="mt-1 size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 group-open:rotate-180"
              aria-hidden
            />
          ) : null}
        </span>
        {below}
      </span>
    </>
  );
  const row = "flex items-start gap-3 rounded-lg px-2 py-1.5";
  return (
    <li
      id={evidenceAnchor(id)}
      {...light.on([id])}
      className={cn(
        "scroll-mt-24 rounded-lg ring-inset transition-[background-color,opacity,box-shadow] duration-200 target:ring-2 target:ring-generated/40",
        lit ? "bg-generated-subtle" : light.lit.length > 0 && "opacity-45",
      )}
    >
      {children ? (
        <details className="group">
          <summary
            className={cn(
              row,
              "list-none outline-none focus-visible:ring-3 focus-visible:ring-ring/40 [&::-webkit-details-marker]:hidden",
            )}
          >
            {head}
          </summary>
          <div className="space-y-2 pt-0.5 pr-3 pb-3 pl-12 text-meta text-muted-foreground">{children}</div>
        </details>
      ) : (
        <div className={row}>{head}</div>
      )}
    </li>
  );
}

/** The gauge of a measured fact, found by how its sentence starts (backend: investigations/collector.py). */
const FACT_STARTS: Record<Measured["key"], string> = {
  load: "Under load",
  oil: "Highest oil temperature",
  tank: "Lowest reservoir pressure",
};

function FactRow({
  fact,
  gauges,
  light,
}: {
  fact: EvidencePackage["facts"][number];
  gauges: Measured[];
  light: Light;
}) {
  const gauge = gauges.find((g) => fact.text.startsWith(FACT_STARTS[g.key]));
  const features = /outside February's range: (.+)\.$/.exec(fact.text)?.[1].split(", ");
  const line = features ? `${features.length} model features outside February's range` : evidenceLine(fact.text);
  return (
    <Row
      id={fact.id}
      light={light}
      line={line}
      below={
        gauge ? (
          <span className="block pb-1.5">
            <RangeTrack measured={gauge} thin />
          </span>
        ) : null
      }
      mark={fact.outside_february ? <Badge variant="warning">{gauge ? compare(gauge).short : "Unusual"}</Badge> : null}
    >
      {features ? (
        <>
          <p>At the highest-scoring window:</p>
          <ul className="list-disc space-y-0.5 pl-4">
            {features.map((name) => (
              <li key={name}>{featureLabel(name)}</li>
            ))}
          </ul>
        </>
      ) : (
        <>
          {gauge ? (
            <p>
              <RangeVerdict measured={gauge} />.
            </p>
          ) : null}
          <p>{fact.text}</p>
        </>
      )}
    </Row>
  );
}

function EvidencePanel({
  evidence,
  gauges,
  modelVersion,
  light,
}: {
  evidence: EvidencePackage;
  gauges: Measured[];
  modelVersion: string | null;
  light: Light;
}) {
  const { search } = evidence;
  return (
    <section aria-label="Evidence" className="panel flex flex-col lg:sticky lg:top-6 lg:max-h-[calc(100svh-3rem)]">
      <header className="space-y-0.5 px-6 pt-5 pb-3">
        <h2 className="display text-base font-semibold">Evidence</h2>
        <p className="text-xs text-muted-foreground">
          Collected by code. <span className="hidden lg:inline">Point at a sentence to see its evidence.</span>
        </p>
      </header>
      {/* On a low screen the list scrolls by itself and fades out where it goes on. */}
      <div className="min-h-0 space-y-4 px-4 pb-6 lg:overflow-y-auto lg:[mask-image:linear-gradient(to_bottom,black_calc(100%-2rem),transparent)]">
        <Group title="Observed facts">
          <ul>
            {evidence.facts.map((fact) => (
              <FactRow key={fact.id} fact={fact} gauges={gauges} light={light} />
            ))}
            {evidence.history.map((earlier) => (
              <Row key={earlier.id} id={earlier.id} light={light} line={evidenceLine(earlier.text)}>
                <p>{earlier.text}</p>
              </Row>
            ))}
          </ul>
          {evidence.history.length === 0 ? (
            <p className="px-2 py-1 text-xs text-muted-foreground">No earlier alert in the 7 days before.</p>
          ) : null}
        </Group>
        <Group title="Documents">
          {evidence.passages.length ? (
            <ul>
              {evidence.passages.map((p) => (
                <Row
                  key={p.id}
                  id={p.id}
                  light={light}
                  line={
                    <>
                      <span className="font-medium">{p.title}</span>
                      <span className="block text-xs leading-4 text-muted-foreground">{p.section}</span>
                    </>
                  }
                >
                  <div className="text-foreground">
                    <PassageText text={p.text} />
                  </div>
                  <p className="text-xs">
                    {p.label} Similarity to the question: <span className="numeric">{formatValue(p.score, 2)}</span>.
                  </p>
                  <Link
                    href={`/knowledge/${encodeURIComponent(p.document_id)}#${sectionAnchor(p.section)}`}
                    className="inline-block font-medium text-brand-text underline-offset-2 hover:underline"
                  >
                    Open the document
                  </Link>
                </Row>
              ))}
            </ul>
          ) : (
            <p className="px-2 py-1 text-meta text-muted-foreground">None was collected; see what is missing.</p>
          )}
          {search ? (
            <details className="group px-2 pt-1 text-xs text-muted-foreground">
              <summary className="w-fit list-none rounded-sm underline-offset-2 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/40 [&::-webkit-details-marker]:hidden">
                How they were found
              </summary>
              <p className="pt-1.5">
                By meaning, with {search.model}, similarity{" "}
                <span className="numeric">{formatValue(search.threshold, 2)}</span> or more, in documents every role may
                read. The questions:
              </p>
              <ul className="list-disc space-y-0.5 pt-1 pl-4">
                {search.questions.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            </details>
          ) : null}
        </Group>
        <Group title="Model estimate">
          <ul>
            <Row id={evidence.alert.id} light={light} line={evidenceLine(evidence.alert.text)}>
              <p>{evidence.alert.text}</p>
              <p>
                Scores are computed by code{modelVersion ? ` with ${modelVersion}` : ""} from the readings. They are
                estimates, not measurements.
              </p>
            </Row>
          </ul>
        </Group>
        <Group title="Data quality">
          <ul>
            {evidence.data_quality.map((q) => (
              <Row
                key={q.id}
                id={q.id}
                light={light}
                line={evidenceLine(q.text)}
                mark={
                  q.problem ? (
                    <Badge variant="warning">Data problem</Badge>
                  ) : (
                    <CircleCheck className="mt-0.5 size-4 shrink-0 text-ok" aria-label="Fine" />
                  )
                }
              />
            ))}
          </ul>
        </Group>
        <Group title="Missing evidence">
          {evidence.missing.length ? (
            <ul className="space-y-1 px-2 py-1 text-meta">
              {evidence.missing.map((m) => (
                <li key={m} className="flex gap-2">
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-warning-text" aria-hidden />
                  {m}
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-2 py-1 text-meta text-muted-foreground">Nothing is missing.</p>
          )}
        </Group>
      </div>
    </section>
  );
}

/**
 * The generated explanation beside the evidence it rests on. Pointing at a sentence lights its
 * evidence, and pointing at evidence lights the sentences that use it.
 */
export function Board({
  explanation,
  evidence,
  gauges,
  modelVersion,
}: {
  explanation: Explanation;
  evidence: EvidencePackage;
  gauges: Measured[];
  modelVersion: string | null;
}) {
  const light = useLight();
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_23rem] xl:grid-cols-[minmax(0,1fr)_26rem]">
      <ExplanationPanel explanation={explanation} required={evidence.required} light={light} />
      <EvidencePanel evidence={evidence} gauges={gauges} modelVersion={modelVersion} light={light} />
    </div>
  );
}
