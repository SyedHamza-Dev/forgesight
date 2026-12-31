import { ChevronDown, FileText, Gauge } from "lucide-react";
import Link from "next/link";

import { PassageText, sectionAnchor } from "@/components/passage-text";
import { featureLabel } from "@/lib/alerts";
import type { EvidencePackage } from "@/lib/types";

type Passage = EvidencePackage["passages"][number];

/** Evidence as code wrote it for the AI, with labels instead of the names and IDs code uses. */
export function readable(text: string): string {
  return text
    .replace(/\s*\([A-Z]\d+\)/g, "")
    .replace(/\b[a-z0-9]+(?:_[a-z0-9]+)+\b/g, (name) => featureLabel(name).replace(",", ""));
}

/** "lowest reservoir pressure 2.15 bar": the start of a fact, for the middle of a sentence. */
export function gist(text: string): string {
  const start = readable(text).split(/;| \(/)[0].replace(/\.$/, "");
  return start[0].toLowerCase() + start.slice(1);
}

/** A document passage by its name; the passage itself opens in place. */
export function PassageSource({ passage }: { passage: Passage }) {
  return (
    <details className="group/passage">
      <summary className="-mx-2 flex list-none items-start gap-2.5 rounded-md px-2 py-1 transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/40 [&::-webkit-details-marker]:hidden">
        <FileText className="mt-px size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="font-medium">{passage.title}</span>
          <span className="block text-muted-foreground">{passage.section}</span>
        </span>
        <ChevronDown
          className="mt-px size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open/passage:rotate-180"
          aria-hidden
        />
      </summary>
      <div className="mt-1.5 mb-3 ml-6.5 space-y-3 rounded-lg bg-subtle p-4 ring-1 ring-border">
        <PassageText text={passage.text} />
        <p className="text-xs text-muted-foreground">{passage.label}</p>
        <Link
          href={`/knowledge/${encodeURIComponent(passage.document_id)}#${sectionAnchor(passage.section)}`}
          className="inline-block font-medium text-brand-text underline-offset-2 hover:underline"
        >
          Open the document
        </Link>
      </div>
    </details>
  );
}

/** What a generated sentence rests on, by name: its documents, then what was measured. */
export function Sources({ ids, evidence }: { ids: string[]; evidence: EvidencePackage }) {
  const passages = evidence.passages.filter((p) => ids.includes(p.id));
  const others = [...evidence.facts, evidence.alert, ...evidence.history, ...evidence.data_quality].filter((e) =>
    ids.includes(e.id),
  );
  return (
    <ul className="space-y-1 text-meta">
      {passages.map((p) => (
        <li key={p.id}>
          <PassageSource passage={p} />
        </li>
      ))}
      {others.map((e) => (
        <li key={e.id} className="flex gap-2.5 py-1">
          <Gauge className="mt-px size-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="min-w-0">{readable(e.text)}</span>
        </li>
      ))}
    </ul>
  );
}
