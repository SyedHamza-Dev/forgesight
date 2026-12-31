"use client";

import { Ban, Fan, MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { errorMessage } from "@/components/form-alert";
import { Initial, RoleMark } from "@/components/role-mark";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import type { Machine, ManagedUser } from "@/lib/types";
import { cn } from "@/lib/utils";

import { DisableDialog, MachinesDialog, RoleDialog } from "./user-dialogs";

type Target = { kind: "role" | "machines" | "disable"; user: ManagedUser } | null;

function machinesSeen(user: ManagedUser, names: Map<string, string>): string {
  if (user.role === "admin") return "Every machine";
  if (user.machine_ids.length === 0) return "No machines";
  return user.machine_ids.map((id) => names.get(id) ?? id).join(", ");
}

function Actions({
  user,
  onChoose,
  onEnable,
}: {
  user: ManagedUser;
  onChoose: (target: Target) => void;
  onEnable: () => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${user.display_name}`}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuItem onSelect={() => onChoose({ kind: "role", user })}>Change role</DropdownMenuItem>
        {user.role === "admin" ? null : (
          <DropdownMenuItem onSelect={() => onChoose({ kind: "machines", user })}>Assign machines</DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        {user.is_active ? (
          <DropdownMenuItem variant="destructive" onSelect={() => onChoose({ kind: "disable", user })}>
            Disable account
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={onEnable}>Enable account</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function UsersList({
  users,
  machines,
  currentUserId,
}: {
  users: ManagedUser[];
  machines: Machine[];
  currentUserId: number;
}) {
  const router = useRouter();
  const [target, setTarget] = useState<Target>(null);
  const close = () => setTarget(null);
  const names = new Map(machines.map((m) => [m.id, m.name]));

  async function enable(user: ManagedUser) {
    try {
      await api(`/admin/users/${user.id}`, { method: "PATCH", body: { is_active: true } });
    } catch (error) {
      toast.error(`Could not enable ${user.display_name}`, { description: errorMessage(error) });
      return;
    }
    toast.success(`${user.display_name} can sign in again`);
    router.refresh();
  }

  return (
    <>
      <ul className="panel divide-y" aria-label="Users">
        {users.map((user) => (
          <li
            key={user.id}
            className="grid grid-cols-[auto_minmax(0,1fr)_2rem] items-center gap-x-4 gap-y-2 px-5 py-3.5 lg:grid-cols-[auto_minmax(0,1.2fr)_7.5rem_minmax(0,1fr)_6rem_2rem]"
          >
            <Initial name={user.display_name} muted={!user.is_active} />
            <div className={cn("min-w-0", !user.is_active && "text-muted-foreground")}>
              <p className="font-medium break-words">
                {user.display_name}
                {user.id === currentUserId ? (
                  <span className="ml-1.5 text-meta font-normal text-muted-foreground">(you)</span>
                ) : null}
              </p>
              <p className="truncate text-meta text-muted-foreground">{user.email}</p>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-meta max-lg:col-span-2 max-lg:col-start-2 max-lg:row-start-2 lg:contents">
              <RoleMark role={user.role} />
              <p className="flex min-w-0 items-center gap-2 text-muted-foreground">
                <Fan className="size-4 shrink-0" strokeWidth={1.8} aria-hidden />
                <span className="sr-only">Machines:</span>
                {machinesSeen(user, names)}
              </p>
              {user.is_active ? (
                <p className="flex items-center gap-2 text-muted-foreground">
                  <span className="size-1.5 rounded-full bg-ok" aria-hidden /> Active
                </p>
              ) : (
                <Badge variant="neutral">
                  <Ban aria-hidden /> Disabled
                </Badge>
              )}
            </div>
            {/* Your own role and status are not changed here, so you cannot lock yourself out. */}
            {user.id === currentUserId ? (
              <span aria-hidden />
            ) : (
              <Actions user={user} onChoose={setTarget} onEnable={() => enable(user)} />
            )}
          </li>
        ))}
      </ul>

      {target?.kind === "role" ? <RoleDialog key={target.user.id} user={target.user} onClose={close} /> : null}
      {target?.kind === "machines" ? (
        <MachinesDialog key={target.user.id} user={target.user} machines={machines} onClose={close} />
      ) : null}
      {target?.kind === "disable" ? <DisableDialog key={target.user.id} user={target.user} onClose={close} /> : null}
    </>
  );
}
