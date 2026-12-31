"use client";

import { Loader2, Wrench } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { FieldError, FormAlert, errorMessage } from "@/components/form-alert";
import { Segmented } from "@/components/segmented";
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
import { Textarea } from "@/components/ui/textarea";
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
        <Button>
          <Wrench aria-hidden /> Create ticket
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Create ticket</DialogTitle>
          <DialogDescription>Someone will act on this, so say it in your own words.</DialogDescription>
        </DialogHeader>
        <form id="create-ticket" onSubmit={submit} noValidate className="space-y-5">
          {failure ? <FormAlert>{failure}</FormAlert> : null}
          <div className="space-y-2">
            <Label htmlFor="ticket-title">Title</Label>
            <Input
              id="ticket-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={150}
              autoComplete="off"
              placeholder="Check the oil cooler"
              aria-invalid={titleError ? true : undefined}
              aria-describedby={titleError ? "ticket-title-error" : undefined}
            />
            <FieldError id="ticket-title-error" message={titleError} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ticket-note">Work to do</Label>
            <Textarea
              id="ticket-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={2000}
              rows={4}
              placeholder="What to do, where, and what to look for"
              aria-invalid={noteError ? true : undefined}
              aria-describedby={noteError ? "ticket-note-error" : undefined}
            />
            <FieldError id="ticket-note-error" message={noteError} />
          </div>
          <Segmented label="Priority" options={TICKET_PRIORITY} value={priority} onChange={setPriority} />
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
