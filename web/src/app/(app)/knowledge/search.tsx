"use client";

import { ArrowRight, Loader2, Search, SearchX, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";

import { formatValue } from "@/components/charts/format";
import { FieldError, FormAlert, errorMessage } from "@/components/form-alert";
import { PassageText, plainText, sectionAnchor } from "@/components/passage-text";
import { EmptyState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import type { SearchAnswer } from "@/lib/types";

const MIN = 3;
const MAX = 500;

const EXAMPLES = ["Why is the oil getting hot?", "How do I find an air leak?", "What does the low-pressure switch do?"];

type Passage = SearchAnswer["passages"][number];

const place = (p: Passage) => `/knowledge/${encodeURIComponent(p.document_id)}#${sectionAnchor(p.section)}`;

function Source({ passage, similarity }: { passage: Passage; similarity: boolean }) {
  return (
    <p className="flex flex-wrap items-baseline justify-between gap-x-4 text-meta text-muted-foreground">
      <span>
        {passage.title} <span className="code ml-1">{passage.document_id}</span>
      </span>
      {similarity ? <span className="numeric">Similarity {formatValue(passage.score, 2)}</span> : null}
    </p>
  );
}

/** The best passage in full; the others as a title and two lines, one click from their place. */
function Passages({ answer }: { answer: SearchAnswer }) {
  const [best, ...others] = answer.passages;
  const byMeaning = answer.method === "embedding";
  const labels = [...new Set(answer.passages.map((p) => p.label))];
  return (
    <>
      <div>
        <h2 className="display text-lg leading-snug font-semibold">
          {answer.passages.length === 1 ? "One place to read" : `${answer.passages.length} places to read`}
        </h2>
        <p role="note" className="text-meta text-muted-foreground">
          {answer.passages.length === 1 ? "It is" : "They are"} not proof that the question is answered. Open the document
          and check.
        </p>
      </div>
      <ol className="space-y-4">
        <li className="panel space-y-4 p-6">
          <div className="space-y-1">
            <Source passage={best} similarity={byMeaning} />
            <h3 className="display text-lg leading-snug font-semibold">{best.section}</h3>
          </div>
          <PassageText text={best.text} className="max-w-[72ch]" />
          <Button variant="outline" size="sm" asChild>
            <Link href={place(best)}>
              Open in the document <ArrowRight aria-hidden />
            </Link>
          </Button>
        </li>
        {others.map((p) => (
          <li key={`${p.document_id}/${p.section}`}>
            <Link
              href={place(p)}
              className="panel group block space-y-1 px-6 py-4 transition-shadow outline-none hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/40"
            >
              <Source passage={p} similarity={byMeaning} />
              <h3 className="font-medium group-hover:text-brand-text">{p.section}</h3>
              <p className="line-clamp-2 max-w-[88ch] text-muted-foreground">{plainText(p.text)}</p>
            </Link>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted-foreground">
        {byMeaning
          ? `Found by meaning with ${answer.model}; passages under a similarity of ${formatValue(answer.threshold ?? 0, 2)} are left out. `
          : null}
        {labels.join(" ")}
      </p>
    </>
  );
}

function Results({ answer }: { answer: SearchAnswer }) {
  return (
    <section aria-label="Search results" className="animate-rise space-y-4">
      {answer.notice ? (
        <p
          role="note"
          className="flex items-start gap-2.5 rounded-lg bg-warning-subtle px-4 py-3 text-sm text-warning-text"
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {answer.notice}
        </p>
      ) : null}
      {answer.insufficient_evidence ? (
        <div className="panel">
          <EmptyState
            icon={SearchX}
            title="No answer in the documents"
            description={
              answer.method === "embedding"
                ? `No passage is close enough to this question (similarity ${formatValue(answer.threshold ?? 0, 2)} or more).`
                : "No passage shares a word with the question."
            }
            className="py-12"
          />
        </div>
      ) : (
        <Passages answer={answer} />
      )}
    </section>
  );
}

export function KnowledgeSearch() {
  const [question, setQuestion] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [answer, setAnswer] = useState<SearchAnswer | null>(null);
  const fieldError = tried && question.trim().length < MIN ? `Write at least ${MIN} characters.` : undefined;

  async function ask(text: string) {
    setTried(true);
    if (busy || text.trim().length < MIN) return;
    setBusy(true);
    setFailure(null);
    setAnswer(null);
    try {
      setAnswer(await api<SearchAnswer>("/knowledge/search", { method: "POST", body: { question: text.trim() } }));
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void ask(question);
  }

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <form
          onSubmit={submit}
          noValidate
          role="search"
          className="flex h-14 items-center gap-3 rounded-xl border border-input bg-card pr-2.5 pl-4.5 shadow-sm transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30"
        >
          <Search className="size-5 shrink-0 text-muted-foreground" strokeWidth={1.8} aria-hidden />
          <label htmlFor="question" className="sr-only">
            Question
          </label>
          <input
            id="question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={MAX}
            autoComplete="off"
            placeholder="Ask about the compressor"
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? "question-error" : "question-help"}
            className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
          <Button type="submit" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Search
          </Button>
        </form>
        <FieldError id="question-error" message={fieldError} />
        <div className="flex flex-wrap items-center gap-2">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => {
                setQuestion(example);
                void ask(example);
              }}
              className="h-8 rounded-full bg-muted px-3.5 text-meta text-muted-foreground transition-colors outline-none hover:bg-brand-subtle hover:text-brand-text focus-visible:ring-3 focus-visible:ring-ring/40"
            >
              {example}
            </button>
          ))}
          <p id="question-help" className="text-xs text-muted-foreground sm:ml-auto">
            Your question is not stored.
          </p>
        </div>
      </div>
      {failure ? <FormAlert>{failure}</FormAlert> : null}
      {busy ? (
        <div className="space-y-4" aria-busy="true" aria-label="Searching">
          <Skeleton className="h-6 w-40" />
          <Skeleton className="h-52 rounded-xl" />
          <Skeleton className="h-24 rounded-xl" />
        </div>
      ) : null}
      {answer ? <Results answer={answer} /> : null}
    </div>
  );
}
