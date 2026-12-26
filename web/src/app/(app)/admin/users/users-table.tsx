"use client";

import { MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { errorMessage } from "@/components/form-alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { ROLE_TONE } from "@/lib/roles";
import type { Machine, ManagedUser } from "@/lib/types";

import { DisableDialog, MachinesDialog, RoleDialog } from "./user-dialogs";

type Target = { kind: "role" | "machines" | "disable"; user: ManagedUser } | null;

function MachineList({ user, machines }: { user: ManagedUser; machines: Machine[] }) {
  if (user.role === "admin") return <span className="text-muted-foreground">All (admin)</span>;
  if (user.machine_ids.length === 0) return <span className="text-muted-foreground">None</span>;
  const names = new Map(machines.map((m) => [m.id, m.name]));
  return <>{user.machine_ids.map((id) => names.get(id) ?? id).join(", ")}</>;
}

export function UsersTable({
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
      <div className="overflow-hidden rounded-md border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Machines</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="w-10">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((user) => {
              const isMe = user.id === currentUserId;
              return (
                <TableRow key={user.id} className={user.is_active ? undefined : "text-muted-foreground"}>
                  <TableCell>
                    <p className="font-medium">
                      {user.display_name}
                      {isMe ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">(you)</span> : null}
                    </p>
                    <p className="text-xs text-muted-foreground">{user.email}</p>
                  </TableCell>
                  <TableCell>
                    <Badge variant={ROLE_TONE[user.role]} className="capitalize">
                      {user.role}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-meta">
                    <MachineList user={user} machines={machines} />
                  </TableCell>
                  <TableCell>
                    {user.is_active ? (
                      <Badge variant="ok">
                        <span className="size-1.5 rounded-full bg-ok" aria-hidden />
                        Active
                      </Badge>
                    ) : (
                      <Badge variant="neutral">
                        <span className="size-1.5 rounded-full bg-muted-foreground/60" aria-hidden />
                        Disabled
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {/* Your own role and status are not changed here, so you cannot lock yourself out. */}
                    {isMe ? null : (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${user.display_name}`}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="min-w-44">
                          <DropdownMenuItem onSelect={() => setTarget({ kind: "role", user })}>
                            Change role
                          </DropdownMenuItem>
                          {user.role === "admin" ? null : (
                            <DropdownMenuItem onSelect={() => setTarget({ kind: "machines", user })}>
                              Assign machines
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          {user.is_active ? (
                            <DropdownMenuItem variant="destructive" onSelect={() => setTarget({ kind: "disable", user })}>
                              Disable account
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem onSelect={() => enable(user)}>Enable account</DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {target?.kind === "role" ? <RoleDialog key={target.user.id} user={target.user} onClose={close} /> : null}
      {target?.kind === "machines" ? (
        <MachinesDialog key={target.user.id} user={target.user} machines={machines} onClose={close} />
      ) : null}
      {target?.kind === "disable" ? <DisableDialog key={target.user.id} user={target.user} onClose={close} /> : null}
    </>
  );
}
