"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { FormAlert, errorMessage } from "@/components/form-alert";
import { Segmented } from "@/components/segmented";
import { api } from "@/lib/api";
import { TICKET_PRIORITY, TICKET_STATUS } from "@/lib/tickets";
import type { Ticket } from "@/lib/types";

/** Status and priority, saved as soon as one is chosen. The API checks the role. */
export function ChangeTicket({ ticket }: { ticket: Ticket }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function change(body: Partial<Pick<Ticket, "status" | "priority">>, done: string) {
    setBusy(true);
    setFailure(null);
    try {
      await api<Ticket>(`/tickets/${ticket.id}`, { method: "PATCH", body });
      toast.success(done);
      router.refresh();
    } catch (error) {
      setFailure(errorMessage(error));
    }
    setBusy(false);
  }

  return (
    <div className="space-y-5">
      {failure ? <FormAlert>{failure}</FormAlert> : null}
      <Segmented
        label="Status"
        options={TICKET_STATUS}
        value={ticket.status}
        onChange={(status) => change({ status }, `Status: ${TICKET_STATUS[status].label}`)}
        disabled={busy}
      />
      <Segmented
        label="Priority"
        options={TICKET_PRIORITY}
        value={ticket.priority}
        onChange={(priority) => change({ priority }, `Priority: ${TICKET_PRIORITY[priority].label}`)}
        disabled={busy}
      />
    </div>
  );
}
