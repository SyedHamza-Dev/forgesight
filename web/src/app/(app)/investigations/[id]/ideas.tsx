import {
  ChevronDown,
  Droplet,
  Fan,
  Lightbulb,
  Loader2,
  Power,
  Sparkles,
  Timer,
  TrainFront,
  TriangleAlert,
  Wind,
  Zap,
} from "lucide-react";
import type { ReactNode } from "react";

import { THE_ALERT, ideasIn, tidySentence, wordsUsed } from "@/lib/ai-text";
import type { EvidencePackage, ExplainedItem, Explanation } from "@/lib/types";
import { cn } from "@/lib/utils";

import { Sources, gist } from "./sources";

const DRAWN = { className: "size-4.5", strokeWidth: 1.9 };
/** A picture to remember an idea by, from the word that comes first in it. */
const PICTURES: [word: RegExp, picture: ReactNode][] = [
  [/leak/i, <Wind key="leak" {...DRAWN} />],
  [/demand|train/i, <TrainFront key="demand" {...DRAWN} />],
  [/start-?up|started|standstill/i, <Power key="start" {...DRAWN} />],
  [/cooler|cooling|airflow|hot day/i, <Fan key="cooling" {...DRAWN} />],
  [/\boil\b(?! cool)/i, <Droplet key="oil" {...DRAWN} />],
  [/motor|current/i, <Zap key="motor" {...DRAWN} />],
  [/under load|longer/i, <Timer key="load" {...DRAWN} />],
];

function pictureOf(idea: string): ReactNode {
  const found = PICTURES.map(([word, picture]) => ({ at: idea.search(word), picture })).filter(({ at }) => at >= 0);
  return found.sort((a, b) => a.at - b.at)[0]?.picture ?? <Lightbulb {...DRAWN} />;
}

/** One idea or check: the point in a line, and where it comes from one click away. */
function Entry({ mark, children, more }: { mark: ReactNode; children: ReactNode; more: ReactNode }) {
  return (
    <li>
      <details className="group/entry">
        <summary className="-mx-3 flex list-none items-start gap-3.5 rounded-lg px-3 py-3 transition-colors outline-none hover:bg-generated-subtle/60 focus-visible:ring-3 focus-visible:ring-ring/40 [&::-webkit-details-marker]:hidden">
          <span
            className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-generated-subtle text-generated-text"
            aria-hidden
          >
            {mark}
          </span>
          <span className="min-w-0 flex-1 self-center">{children}</span>
          <ChevronDown
            className="mt-2 size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open/entry:rotate-180"
            aria-hidden
          />
        </summary>
        <div className="space-y-2.5 pt-0.5 pb-4 pl-11.5 text-meta">{more}</div>
      </details>
    </li>
  );
}

function Reason({ item, named, evidence }: { item: ExplainedItem; named: boolean; evidence: EvidencePackage }) {
  const { about, ideas } = ideasIn(item.text);
  return (
    <Entry
      mark={pictureOf(ideas[0])}
      more={
        <>
          <p className="text-muted-foreground">
            The AI wrote: &ldquo;{tidySentence(item.text)}&rdquo; It based this on:
          </p>
          <Sources ids={item.evidence} evidence={evidence} />
        </>
      }
    >
      {named && about ? <span className="block pb-0.5 text-meta text-muted-foreground">{about}</span> : null}
      {ideas.map((idea) => (
        <span key={idea} className="flex gap-2.5 text-base leading-6 font-medium">
          {ideas.length > 1 ? <span className="mt-2.5 size-1.25 shrink-0 rounded-full bg-generated" aria-hidden /> : null}
          <span className="min-w-0">{idea}</span>
        </span>
      ))}
    </Entry>
  );
}

function Check({ item, number, evidence }: { item: ExplainedItem; number: number; evidence: EvidencePackage }) {
  return (
    <Entry
      mark={<span className="numeric text-sm font-semibold">{number}</span>}
      more={<Sources ids={item.evidence} evidence={evidence} />}
    >
      {tidySentence(item.text)}
    </Entry>
  );
}

/** A list whose lines open to their source, or a sentence on why it is empty. */
function Part({ title, empty, children }: { title: string; empty: string | null; children: ReactNode }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4 pb-1.5">
        <h3 className="display text-base font-semibold">{title}</h3>
        {empty ? null : (
          <p className="text-xs text-muted-foreground" aria-hidden>
            Source
          </p>
        )}
      </div>
      {empty ? <p className="py-1.5 text-muted-foreground">{empty}</p> : children}
    </div>
  );
}

function Written({ explanation, evidence }: { explanation: Explanation; evidence: EvidencePackage }) {
  const { summary, hypotheses, checks, missing } = explanation;
  const items = [...summary, ...hypotheses, ...checks, ...missing];
  if (items.length === 0) {
    return (
      <p className="p-5 text-muted-foreground sm:p-6">
        No sentence of the answer passed the checks. The evidence is complete without it.
      </p>
    );
  }
  const cited = new Set(items.flatMap((i) => i.evidence));
  // What code found unusual, in the facts and in the data itself.
  const ignored = [...evidence.facts, ...evidence.data_quality].filter(
    ({ id }) => evidence.required.includes(id) && !cited.has(id),
  );
  const words = wordsUsed([...hypotheses, ...checks, ...ignored].map((i) => i.text));
  // "High oil temperature" over a reason only helps when the reasons are about different things.
  const named = hypotheses.length > 1 && hypotheses.some((h) => ![null, THE_ALERT].includes(ideasIn(h.text).about));
  return (
    <div className="space-y-5 p-5 sm:p-6">
      <div className="grid gap-x-12 gap-y-7 lg:grid-cols-2">
        <Part title="Possible reasons" empty={hypotheses.length ? null : "The AI gave no reason that passed the checks."}>
          <ul>
            {hypotheses.map((item, i) => (
              <Reason key={i} item={item} named={named} evidence={evidence} />
            ))}
          </ul>
        </Part>
        <Part title="What to check" empty={checks.length ? null : "The AI gave no check that rests on a document."}>
          <ol>
            {checks.map((item, i) => (
              <Check key={i} item={item} number={i + 1} evidence={evidence} />
            ))}
          </ol>
        </Part>
      </div>
      {ignored.length ? (
        <p role="note" className="flex gap-2.5 rounded-lg bg-warning-subtle px-4 py-3 text-meta text-warning-text">
          <TriangleAlert className="mt-px size-4 shrink-0" aria-hidden />
          <span className="min-w-0">
            <span className="font-medium">Unusual, but the AI does not mention it:</span>{" "}
            {ignored.map(({ text }) => gist(text)).join("; ")}.
          </span>
        </p>
      ) : null}
      {words.length ? (
        <p className="text-xs text-muted-foreground">
          In plain words:{" "}
          {words.map(({ word, meaning }, i) => (
            <span key={word}>
              {i ? "; " : null}
              <span className="font-medium text-foreground">{word}</span> means {meaning}
            </span>
          ))}
          .
        </p>
      ) : null}
    </div>
  );
}

function Waiting({ explanation }: { explanation: Explanation }) {
  return (
    <div className="space-y-5 p-5 sm:p-6">
      <p className="flex items-center gap-2.5" aria-live="polite">
        <Loader2 className="size-4 shrink-0 animate-spin text-generated" aria-hidden />
        {explanation.status === "running"
          ? "Reading the evidence. On a laptop that takes a minute or two."
          : "Waiting for the worker to start. If this stays, the worker may not be running."}
      </p>
      <div className="grid gap-x-12 gap-y-5 lg:grid-cols-2" aria-hidden>
        {["w-1/2", "w-11/12", "w-2/3", "w-4/5"].map((width, i) => (
          <div key={width} className="flex items-center gap-3.5">
            <span
              className="size-8 shrink-0 animate-pulse rounded-lg bg-generated/15"
              style={{ animationDelay: `${i * 200}ms` }}
            />
            <span
              className={cn("h-3 animate-pulse rounded-full bg-generated/15", width)}
              style={{ animationDelay: `${i * 200}ms` }}
            />
          </div>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">The evidence is already complete. This page updates on its own.</p>
    </div>
  );
}

/** What the language model makes of the evidence: ideas for a person to check. */
export function Ideas({ explanation, evidence }: { explanation: Explanation; evidence: EvidencePackage }) {
  const { status } = explanation;
  return (
    <section aria-label="Explanation" className="panel overflow-hidden">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-generated/15 bg-generated-subtle px-5 py-3 sm:px-6">
        <Sparkles className="size-4.5 text-generated" aria-hidden />
        <h2 className="font-medium text-generated-text">
          {status === "done"
            ? "Written by AI, not verified"
            : status === "failed"
              ? "No AI explanation"
              : "The AI is looking for reasons"}
        </h2>
        {status === "done" ? (
          <p className="text-meta text-generated-text/80 sm:ml-auto">Ideas to look into, not confirmed faults</p>
        ) : null}
      </header>
      {status === "done" ? (
        <Written explanation={explanation} evidence={evidence} />
      ) : status === "failed" ? (
        <p className="p-5 sm:p-6">{explanation.failure} The evidence is complete without it.</p>
      ) : (
        <Waiting explanation={explanation} />
      )}
    </section>
  );
}
