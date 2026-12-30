"use client";

import { Loader2, ScanSearch } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { FormAlert, errorMessage } from "@/components/form-alert";
import { Timestamp } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { EXPLANATION_STATUS } from "@/lib/investigations";
import type { Investigation, InvestigationSummary } from "@/lib/types";

/** Earlier investigations of the alert, and "Start investigation" for engineers and admins. */
export function Investigations({
  alertId,
  investigations,
  canStart,
}: {
  alertId: number;
  investigations: InvestigationSummary[];
  canStart: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function start() {
    setBusy(true);
    setFailure(null);
    try {
      const created = await api<Investigation>("/investigations", { method: "POST", body: { alert_id: alertId } });
      router.push(`/investigations/${created.id}`);
    } catch (error) {
      setFailure(errorMessage(error));
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {failure ? <FormAlert>{failure}</FormAlert> : null}
      {investigations.length ? (
        <ul className="divide-y rounded-md border">
          {investigations.map((i) => (
            <li key={i.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-sm">
              <span className="flex flex-wrap items-center gap-2">
                <Link href={`/investigations/${i.id}`} className="font-medium underline-offset-2 hover:underline">
                  Investigation {i.id}
                </Link>
                <span className="text-muted-foreground">
                  {i.created_by}, <Timestamp value={i.created_at} seconds={false} />
                </span>
              </span>
              <Badge variant={EXPLANATION_STATUS[i.explanation_status].tone}>
                {EXPLANATION_STATUS[i.explanation_status].short}
              </Badge>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Nobody has investigated this alert yet.</p>
      )}
      {canStart ? (
        <div className="space-y-1.5">
          <Button onClick={start} disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : <ScanSearch aria-hidden />}
            Start investigation
          </Button>
          <p className="text-xs text-muted-foreground">
            Code collects the evidence now; a local language model then explains it, which takes a minute or two.
          </p>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">Engineers and admins start investigations.</p>
      )}
    </div>
  );
}
