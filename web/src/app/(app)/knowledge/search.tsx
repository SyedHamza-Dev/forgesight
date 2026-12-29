"use client";

import { Info, Loader2, Search, SearchX, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useState } from "react";

import { formatValue } from "@/components/charts/format";
import { FieldError, FormAlert, errorMessage } from "@/components/form-alert";
import { PassageText, sectionAnchor } from "@/components/passage-text";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api } from "@/lib/api";
import type { SearchAnswer } from "@/lib/types";

const MIN = 3;
const MAX = 500;

function Results({ answer }: { answer: SearchAnswer }) {
  const byMeaning = answer.method === "embedding";
  return (
    <section aria-label="Search results" className="space-y-3">
      {answer.notice ? (
        <div role="note" className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-subtle px-4 py-3 text-sm text-warning-text">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p>{answer.notice}</p>
        </div>
      ) : null}
      {answer.insufficient_evidence ? (
        <div className="rounded-md border border-dashed border-border-strong">
          <EmptyState
            icon={SearchX}
            title="No answer in the documents"
            description={
              byMeaning
                ? `No passage is similar enough to the question (similarity ${formatValue(answer.threshold ?? 0, 2)} or more). The documents may not cover it.`
                : "No passage shares a word with the question."
            }
          />
        </div>
      ) : (
        <>
          <div role="note" className="flex items-start gap-2 rounded-md border border-info/40 bg-info-subtle px-4 py-3 text-sm text-info-text">
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            <p>
              These passages are places to read, not proof that the question is answered. Open the document and
              check.
            </p>
          </div>
          {byMeaning ? (
            <p className="text-xs text-muted-foreground">
              Found by meaning with {answer.model}. Passages with a similarity below{" "}
              <span className="numeric">{formatValue(answer.threshold ?? 0, 2)}</span> are left out.
            </p>
          ) : null}
          <ol className="space-y-3">
            {answer.passages.map((p) => (
              <li key={`${p.document_id}/${p.section}`} className="space-y-2 rounded-md border bg-background p-4 shadow-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={`/knowledge/${encodeURIComponent(p.document_id)}#${sectionAnchor(p.section)}`}
                      className="text-sm font-medium underline-offset-2 hover:underline"
                    >
                      {p.title}: {p.section}
                    </Link>
                    <p className="numeric text-xs text-muted-foreground">{p.document_id}</p>
                  </div>
                  {byMeaning ? (
                    <Badge variant="neutral" className="numeric">
                      Similarity {formatValue(p.score, 2)}
                    </Badge>
                  ) : null}
                </div>
                <PassageText text={p.text} />
                <p className="text-xs text-muted-foreground">{p.label}</p>
              </li>
            ))}
          </ol>
        </>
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
  const tooShort = question.trim().length < MIN;
  const fieldError = tried && tooShort ? `Write at least ${MIN} characters.` : undefined;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (tooShort) return;
    setBusy(true);
    setFailure(null);
    try {
      setAnswer(await api<SearchAnswer>("/knowledge/search", { method: "POST", body: { question: question.trim() } }));
    } catch (error) {
      setAnswer(null);
      setFailure(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-2" noValidate role="search">
        <Label htmlFor="question">Question</Label>
        <div className="flex gap-2">
          <Input
            id="question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={MAX}
            placeholder="For example: why is the oil temperature rising?"
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={fieldError ? "question-error" : "question-help"}
          />
          <Button type="submit" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Search aria-hidden />}
            Search
          </Button>
        </div>
        {fieldError ? (
          <FieldError id="question-error" message={fieldError} />
        ) : (
          <p id="question-help" className="text-xs text-muted-foreground">
            Searches the documents your role may read. The question is not stored.
          </p>
        )}
      </form>
      {failure ? <FormAlert>{failure}</FormAlert> : null}
      {answer ? <Results answer={answer} /> : null}
    </div>
  );
}
