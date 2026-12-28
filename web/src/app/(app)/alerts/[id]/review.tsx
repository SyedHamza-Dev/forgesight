"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { FieldError, FormAlert, errorMessage } from "@/components/form-alert";
import { Timestamp } from "@/components/timestamp";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { OUTCOMES } from "@/lib/alerts";
import { api } from "@/lib/api";
import type { AlertDetail, Outcome } from "@/lib/types";

const NOTE_LIMIT = 2000;

function History({ review }: { review: AlertDetail["review"] }) {
  if (!review.acknowledged_at && !review.resolved_at) {
    return <p className="text-sm text-muted-foreground">Nobody has reviewed this alert yet.</p>;
  }
  return (
    <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {review.acknowledged_at ? (
        <div>
          <dt className="text-xs text-muted-foreground">Acknowledged</dt>
          <dd>
            {review.acknowledged_by ?? "Unknown user"}, <Timestamp value={review.acknowledged_at} seconds={false} />
          </dd>
        </div>
      ) : null}
      {review.resolved_at ? (
        <>
          <div>
            <dt className="text-xs text-muted-foreground">Resolved</dt>
            <dd>
              {review.resolved_by ?? "Unknown user"}, <Timestamp value={review.resolved_at} seconds={false} />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Outcome</dt>
            <dd>{review.outcome ? OUTCOMES[review.outcome].label : "-"}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs text-muted-foreground">Note</dt>
            <dd className="whitespace-pre-wrap">{review.note}</dd>
          </div>
        </>
      ) : null}
    </dl>
  );
}

function ResolveForm({ alertId }: { alertId: number }) {
  const router = useRouter();
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [note, setNote] = useState("");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const outcomeError = tried && !outcome ? "Choose an outcome." : undefined;
  const noteError = tried && !note.trim() ? "Write what was checked and found." : undefined;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (!outcome || !note.trim()) return;
    setBusy(true);
    setFailure(null);
    try {
      await api(`/alerts/${alertId}/resolve`, { method: "POST", body: { outcome, note } });
    } catch (error) {
      setFailure(errorMessage(error));
      setBusy(false);
      return;
    }
    toast.success("Alert resolved");
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4 border-t pt-4" noValidate>
      <h3 className="text-sm font-medium">Resolve</h3>
      {failure ? <FormAlert>{failure}</FormAlert> : null}
      <fieldset className="space-y-2" aria-describedby={outcomeError ? "outcome-error" : undefined}>
        <legend className="mb-2 text-sm">Outcome</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {(Object.keys(OUTCOMES) as Outcome[]).map((key) => (
            <label
              key={key}
              className="flex cursor-pointer gap-3 rounded-md border p-3 transition-colors hover:bg-accent has-checked:border-brand has-checked:bg-brand-subtle"
            >
              <input
                type="radio"
                name="outcome"
                value={key}
                checked={outcome === key}
                onChange={() => setOutcome(key)}
                className="mt-0.5 accent-brand"
              />
              <span className="space-y-0.5">
                <span className="block text-sm font-medium">{OUTCOMES[key].label}</span>
                <span className="block text-xs text-muted-foreground">{OUTCOMES[key].description}</span>
              </span>
            </label>
          ))}
        </div>
        <FieldError id="outcome-error" message={outcomeError} />
      </fieldset>
      <div className="space-y-1.5">
        <Label htmlFor="note">Note</Label>
        <textarea
          id="note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={NOTE_LIMIT}
          rows={3}
          aria-invalid={noteError ? true : undefined}
          aria-describedby={noteError ? "note-error" : "note-help"}
          className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20"
        />
        {noteError ? (
          <FieldError id="note-error" message={noteError} />
        ) : (
          <p id="note-help" className="text-xs text-muted-foreground">
            What was checked and what was found. Up to {NOTE_LIMIT} characters.
          </p>
        )}
      </div>
      <Button type="submit" disabled={busy}>
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
        Resolve alert
      </Button>
    </form>
  );
}

/** Acknowledge for every role; resolve for engineers and admins. The API checks both. */
export function Review({ alert, canResolve }: { alert: AlertDetail; canResolve: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function acknowledge() {
    setBusy(true);
    setFailure(null);
    try {
      await api(`/alerts/${alert.id}/acknowledge`, { method: "POST" });
    } catch (error) {
      setFailure(errorMessage(error));
      setBusy(false);
      return;
    }
    toast.success("Alert acknowledged");
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {failure ? <FormAlert>{failure}</FormAlert> : null}
      <History review={alert.review} />
      {alert.status === "new" ? (
        <Button variant="outline" onClick={acknowledge} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
          Acknowledge
        </Button>
      ) : null}
      {alert.status !== "resolved" ? (
        canResolve ? (
          <ResolveForm alertId={alert.id} />
        ) : (
          <p className="text-xs text-muted-foreground">Engineers and admins resolve alerts.</p>
        )
      ) : null}
    </div>
  );
}
