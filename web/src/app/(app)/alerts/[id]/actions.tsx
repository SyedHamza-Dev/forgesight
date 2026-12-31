"use client";

import { ArrowRight, Check, CheckCheck, Loader2, ScanSearch } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { FieldError, FormAlert, errorMessage } from "@/components/form-alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { OUTCOMES } from "@/lib/alerts";
import { api } from "@/lib/api";
import type { AlertDetail, Investigation, Outcome } from "@/lib/types";

const NOTE_LIMIT = 2000;
/** On a phone the main action comes first, on a row of its own. */
const MAIN = "max-sm:order-first max-sm:w-full";

/** Collects the evidence and opens it; the explanation follows a minute or two later. */
export function StartInvestigation({
  alertId,
  again = false,
}: {
  alertId: number;
  /** There is one already: a quieter button. */
  again?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    try {
      const created = await api<Investigation>("/investigations", { method: "POST", body: { alert_id: alertId } });
      router.push(`/investigations/${created.id}`);
    } catch (error) {
      toast.error("The investigation did not start", { description: errorMessage(error) });
      setBusy(false);
    }
  }

  return (
    <Button
      onClick={start}
      disabled={busy}
      variant={again ? "outline" : "default"}
      size={again ? "sm" : "default"}
      className={again ? undefined : MAIN}
    >
      {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ScanSearch aria-hidden />}
      {again ? "Investigate again" : "Start investigation"}
    </Button>
  );
}

function Resolve({ alertId }: { alertId: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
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
    setOpen(false);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <CheckCheck aria-hidden /> Resolve
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>What did you find?</DialogTitle>
          <DialogDescription>This closes the review. It cannot be changed afterwards.</DialogDescription>
        </DialogHeader>
        <form id="resolve" onSubmit={submit} className="space-y-5" noValidate>
          {failure ? <FormAlert>{failure}</FormAlert> : null}
          <fieldset aria-describedby={outcomeError ? "outcome-error" : undefined}>
            <legend className="mb-2 text-sm font-medium">Outcome</legend>
            <div className="space-y-2">
              {(Object.keys(OUTCOMES) as Outcome[]).map((key) => (
                <label
                  key={key}
                  className="flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-2.5 transition-colors hover:bg-subtle has-checked:border-brand has-checked:bg-brand-subtle has-focus-visible:ring-3 has-focus-visible:ring-ring/40"
                >
                  <input
                    type="radio"
                    name="outcome"
                    value={key}
                    checked={outcome === key}
                    onChange={() => setOutcome(key)}
                    className="size-4 accent-brand outline-none"
                  />
                  <span>
                    <span className="block font-medium">{OUTCOMES[key].label}</span>
                    <span className="block text-xs text-muted-foreground">{OUTCOMES[key].description}</span>
                  </span>
                </label>
              ))}
            </div>
            <div className="mt-1.5">
              <FieldError id="outcome-error" message={outcomeError} />
            </div>
          </fieldset>
          <div className="space-y-2">
            <Label htmlFor="note">Note</Label>
            <Textarea
              id="note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={NOTE_LIMIT}
              rows={3}
              placeholder="What was checked and what was found"
              aria-invalid={noteError ? true : undefined}
              aria-describedby={noteError ? "note-error" : undefined}
            />
            <FieldError id="note-error" message={noteError} />
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form="resolve" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Resolve alert
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * What a person can do next, most useful first: look into it, say it was seen, or close it.
 * Everyone may acknowledge; engineers and admins do the rest. The API checks all of it.
 */
export function AlertActions({
  alert,
  engineer,
  readOnly,
  latestInvestigation,
}: {
  alert: AlertDetail;
  engineer: boolean;
  readOnly: boolean;
  latestInvestigation: number | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function acknowledge() {
    setBusy(true);
    try {
      await api(`/alerts/${alert.id}/acknowledge`, { method: "POST" });
      toast.success("Alert acknowledged");
      router.refresh();
    } catch (error) {
      toast.error("The alert was not acknowledged", { description: errorMessage(error) });
    }
    setBusy(false);
  }

  return (
    <>
      {alert.status === "new" && !readOnly ? (
        <Button variant="outline" onClick={acknowledge} disabled={busy}>
          {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Check aria-hidden />}
          Acknowledge
        </Button>
      ) : null}
      {engineer && alert.status !== "resolved" ? <Resolve alertId={alert.id} /> : null}
      {latestInvestigation !== null ? (
        <Button asChild className={MAIN}>
          <Link href={`/investigations/${latestInvestigation}`}>
            Open investigation <ArrowRight data-icon="inline-end" aria-hidden />
          </Link>
        </Button>
      ) : engineer ? (
        <StartInvestigation alertId={alert.id} />
      ) : null}
    </>
  );
}
