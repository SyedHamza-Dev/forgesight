"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { FormAlert, errorMessage } from "@/components/form-alert";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { TICKET_PRIORITY, TICKET_STATUS } from "@/lib/tickets";
import type { Ticket } from "@/lib/types";

const FIELDS = [
  { name: "status", label: "Status", options: TICKET_STATUS },
  { name: "priority", label: "Priority", options: TICKET_PRIORITY },
] as const;

/** Status and priority, saved as soon as one is chosen. The API checks the role. */
export function ChangeTicket({ ticket }: { ticket: Ticket }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function change(name: string, label: string, value: string) {
    setBusy(true);
    setFailure(null);
    try {
      await api<Ticket>(`/tickets/${ticket.id}`, { method: "PATCH", body: { [name]: value } });
      toast.success(`${label} changed`);
      router.refresh();
    } catch (error) {
      setFailure(errorMessage(error));
    }
    setBusy(false);
  }

  return (
    <div className="space-y-3">
      {failure ? <FormAlert>{failure}</FormAlert> : null}
      <div className="flex flex-wrap gap-4">
        {FIELDS.map(({ name, label, options }) => (
          <div key={name} className="grid w-44 gap-1.5">
            <Label htmlFor={`ticket-${name}`}>{label}</Label>
            <Select value={ticket[name]} onValueChange={(value) => change(name, label, value)} disabled={busy}>
              <SelectTrigger id={`ticket-${name}`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(options).map(([value, option]) => (
                  <SelectItem key={value} value={value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
    </div>
  );
}
