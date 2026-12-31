"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type MouseEvent, useState } from "react";
import { toast } from "sonner";

import { FormAlert, errorMessage } from "@/components/form-alert";
import { RoleMark } from "@/components/role-mark";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { ROLE_SUMMARY } from "@/lib/roles";
import { type Machine, type ManagedUser, ROLES, type Role } from "@/lib/types";

type DialogProps = { user: ManagedUser; onClose: () => void };

/** Runs a change, then closes the dialog and reloads the server data, or keeps the error. */
function useSave(onClose: () => void) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function save(change: () => Promise<unknown>, success: string) {
    setBusy(true);
    setFailure(null);
    try {
      await change();
    } catch (error) {
      setFailure(errorMessage(error));
      setBusy(false);
      return;
    }
    toast.success(success);
    onClose();
    router.refresh();
  }
  return { busy, failure, save };
}

function SaveButton({ busy, disabled, children, ...props }: { busy: boolean; disabled?: boolean; children: string; onClick: () => void }) {
  return (
    <Button disabled={busy || disabled} {...props}>
      {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
      {children}
    </Button>
  );
}

export function RoleDialog({ user, onClose }: DialogProps) {
  const [role, setRole] = useState<Role>(user.role);
  const { busy, failure, save } = useSave(onClose);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Change role</DialogTitle>
          <DialogDescription>
            {user.display_name} gets the new permissions on their next page load.
          </DialogDescription>
        </DialogHeader>
        {failure ? <FormAlert>{failure}</FormAlert> : null}
        <fieldset className="space-y-2">
          <legend className="sr-only">Role</legend>
          {ROLES.map((option) => (
            <label
              key={option}
              className="flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-2.5 transition-colors hover:bg-subtle has-checked:border-brand has-checked:bg-brand-subtle has-focus-visible:ring-3 has-focus-visible:ring-ring/40"
            >
              <input
                type="radio"
                name="role"
                value={option}
                checked={role === option}
                onChange={() => setRole(option)}
                className="size-4 accent-brand outline-none"
              />
              <span>
                <RoleMark role={option} className="font-medium" />
                <span className="block text-xs text-muted-foreground">{ROLE_SUMMARY[option]}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <SaveButton
            busy={busy}
            disabled={role === user.role}
            onClick={() =>
              save(
                () => api(`/admin/users/${user.id}`, { method: "PATCH", body: { role } }),
                // Every role name starts with a vowel.
                `${user.display_name} is now an ${role}`,
              )
            }
          >
            Save role
          </SaveButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function MachinesDialog({ user, machines, onClose }: DialogProps & { machines: Machine[] }) {
  const [selected, setSelected] = useState(() => new Set(user.machine_ids));
  const { busy, failure, save } = useSave(onClose);

  function toggle(id: string, on: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Assign machines</DialogTitle>
          <DialogDescription>{user.display_name} only sees the machines chosen here.</DialogDescription>
        </DialogHeader>
        {failure ? <FormAlert>{failure}</FormAlert> : null}
        {machines.length === 0 ? (
          <p className="text-sm text-muted-foreground">No machines exist yet.</p>
        ) : (
          <fieldset className="space-y-2">
            <legend className="sr-only">Machines</legend>
            {machines.map((machine) => (
              <label
                key={machine.id}
                className="flex cursor-pointer items-center gap-3 rounded-lg border px-4 py-2.5 transition-colors hover:bg-subtle has-data-checked:border-brand has-data-checked:bg-brand-subtle"
              >
                <Checkbox
                  checked={selected.has(machine.id)}
                  onCheckedChange={(checked) => toggle(machine.id, checked === true)}
                />
                <span className="min-w-0">
                  <span className="block font-medium">{machine.name}</span>
                  <span className="code block text-muted-foreground">{machine.id}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <SaveButton
            busy={busy}
            disabled={machines.length === 0}
            onClick={() =>
              save(
                () =>
                  api(`/admin/users/${user.id}/machines`, {
                    method: "PUT",
                    body: { machine_ids: [...selected] },
                  }),
                `Machines updated for ${user.display_name}`,
              )
            }
          >
            Save machines
          </SaveButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DisableDialog({ user, onClose }: DialogProps) {
  const { busy, failure, save } = useSave(onClose);

  function confirm(event: MouseEvent) {
    // Keep the dialog open until the request finishes, so an error can be shown in it.
    event.preventDefault();
    void save(
      () => api(`/admin/users/${user.id}`, { method: "PATCH", body: { is_active: false } }),
      `${user.display_name} is disabled`,
    );
  }

  return (
    <AlertDialog open onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Disable {user.display_name}?</AlertDialogTitle>
          <AlertDialogDescription>
            They are signed out now and cannot sign in until you enable the account again.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {failure ? <FormAlert>{failure}</FormAlert> : null}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" disabled={busy} onClick={confirm}>
            {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
            Disable account
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
