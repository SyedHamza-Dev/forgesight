"use client";

import { ClipboardList, Loader2 } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { TICKET_PRIORITY } from "@/lib/tickets";
import type { Ticket, TicketPriority } from "@/lib/types";

/** The person writes the work themselves; nothing is copied from the generated explanation. */
export function CreateTicket({ investigationId }: { investigationId: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [priority, setPriority] = useState<TicketPriority>("medium");
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const titleError = tried && !title.trim() ? "Enter a title." : undefined;
  const noteError = tried && !note.trim() ? "Write what should be done." : undefined;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTried(true);
    if (!title.trim() || !note.trim()) return;
    setBusy(true);
    setFailure(null);
    try {
      const ticket = await api<Ticket>("/tickets", {
        method: "POST",
        body: { investigation_id: investigationId, title, note, priority },
      });
      toast.success("Ticket created");
      // Next.js keeps this page mounted after leaving it, so an open form would still be there.
      setOpen(false);
      router.push(`/tickets/${ticket.id}`);
    } catch (error) {
      setFailure(errorMessage(error));
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <ClipboardList aria-hidden /> Create ticket
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create ticket</DialogTitle>
          <DialogDescription>Say what should be done, in your own words.</DialogDescription>
        </DialogHeader>
        <form id="create-ticket" onSubmit={submit} noValidate className="space-y-4">
          {failure ? <FormAlert>{failure}</FormAlert> : null}
          <div className="grid gap-1.5">
            <Label htmlFor="ticket-title">Title</Label>
            <Input
              id="ticket-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={150}
              autoComplete="off"
              aria-invalid={titleError ? true : undefined}
              aria-describedby={titleError ? "ticket-title-error" : undefined}
            />
            <FieldError id="ticket-title-error" message={titleError} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ticket-note">Work to do</Label>
            <textarea
              id="ticket-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={2000}
              rows={4}
              aria-invalid={noteError ? true : undefined}
              aria-describedby={noteError ? "ticket-note-error" : undefined}
              className="w-full rounded-md border border-input bg-background px-2.5 py-1.5 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20"
            />
            <FieldError id="ticket-note-error" message={noteError} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="ticket-priority">Priority</Label>
            <Select value={priority} onValueChange={(value) => setPriority(value as TicketPriority)}>
              <SelectTrigger id="ticket-priority" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(TICKET_PRIORITY).map(([value, option]) => (
                  <SelectItem key={value} value={value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button type="submit" form="create-ticket" disabled={busy}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Create ticket
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
