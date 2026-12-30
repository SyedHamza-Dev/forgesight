import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState, ForbiddenState } from "@/components/states";
import { Timestamp } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Forbidden, getCurrentUser, serverApi } from "@/lib/server/session";
import type { ManagedUser } from "@/lib/types";

export const metadata: Metadata = { title: "Audit log" };

const PAGE_SIZE = 50;

/** As returned by GET /admin/audit. */
type Entry = {
  id: number;
  occurred_at: string;
  actor_type: string;
  actor_id: string | null;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  outcome: "allowed" | "denied" | "failed";
  request_id: string | null;
};

const ACTIONS: Record<string, string> = {
  "auth.login": "Sign in",
  "auth.logout": "Sign out",
  "auth.access": "API request",
  "permission.check": "Permission check",
  "user.create": "User created",
  "user.enable": "Account enabled",
  "user.disable": "Account disabled",
  "user.set_machines": "Machines assigned",
  "machine.view": "Machine viewed",
  "alert.view": "Alert viewed",
  "alert.acknowledge": "Alert acknowledged",
  "alert.resolve": "Alert resolved",
  "document.import": "Document imported",
  "document.search": "Documents searched",
  "document.view": "Document viewed",
  "investigation.start": "Investigation started",
  "investigation.view": "Investigation viewed",
  "ticket.create": "Ticket created",
  "ticket.update": "Ticket changed",
  "ticket.view": "Ticket viewed",
};

function actionLabel(action: string): string {
  if (action.startsWith("user.set_role.")) return `Role set to ${action.slice("user.set_role.".length)}`;
  return ACTIONS[action] ?? action;
}

const OUTCOME_TONE = { allowed: "ok", denied: "critical", failed: "warning" } as const;

type People = Map<string, ManagedUser>;

function Actor({ entry, people }: { entry: Entry; people: People }) {
  if (entry.actor_type === "anonymous") return <span className="text-muted-foreground">Not signed in</span>;
  if (entry.actor_type === "cli") return <span className="text-muted-foreground">Command line</span>;
  const person = entry.actor_id ? people.get(entry.actor_id) : undefined;
  if (!person) return <span className="numeric">{`${entry.actor_type} ${entry.actor_id ?? ""}`.trim()}</span>;
  return (
    <>
      <p>{person.display_name}</p>
      <p className="text-xs text-muted-foreground">{person.email}</p>
    </>
  );
}

function Target({ entry, people }: { entry: Entry; people: People }) {
  const { resource_type: type, resource_id: id } = entry;
  if (!type || !id) return <span className="text-muted-foreground">-</span>;
  if (type === "user") {
    const person = people.get(id);
    return person ? <>{person.display_name}</> : <span className="numeric">user {id}</span>;
  }
  // Failed sign-ins store a hash of the typed email, never the email itself.
  if (type === "email_sha256") {
    return (
      <span className="text-muted-foreground" title={id}>
        Email hash <span className="numeric">{id.slice(0, 8)}</span>
      </span>
    );
  }
  return <span className="numeric">{id}</span>;
}

function parseBefore(value: string | string[] | undefined): number | null {
  const n = typeof value === "string" ? Number(value) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

async function AuditTable({ searchParams }: { searchParams: PageProps<"/admin/audit">["searchParams"] }) {
  const before = parseBefore((await searchParams).before);
  let entries: Entry[];
  let users: ManagedUser[];
  try {
    // One extra entry tells whether an older page exists.
    const query = `limit=${PAGE_SIZE + 1}${before ? `&before_id=${before}` : ""}`;
    [entries, users] = await Promise.all([
      serverApi<Entry[]>(`/admin/audit?${query}`),
      serverApi<ManagedUser[]>("/admin/users"),
    ]);
  } catch (error) {
    if (error instanceof Forbidden) return <ForbiddenState />;
    throw error;
  }

  const hasOlder = entries.length > PAGE_SIZE;
  const shown = entries.slice(0, PAGE_SIZE);
  const people: People = new Map(users.map((u) => [String(u.id), u]));

  if (shown.length === 0) {
    return (
      <EmptyState
        title={before ? "No older entries" : "No audit entries yet"}
        description={before ? "This is the start of the log." : "Sign-ins and administrative actions appear here."}
        action={
          before ? (
            <Button variant="outline" size="sm" asChild>
              <Link href="/admin/audit">Back to newest</Link>
            </Button>
          ) : null
        }
      />
    );
  }

  return (
    <div className="space-y-3">
      <div className="overflow-hidden rounded-md border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Time (UTC)</TableHead>
              <TableHead>Who</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Target</TableHead>
              <TableHead>Outcome</TableHead>
              <TableHead>Request ID</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((entry) => (
              <TableRow key={entry.id}>
                <TableCell className="whitespace-nowrap text-muted-foreground">
                  <Timestamp value={entry.occurred_at} />
                </TableCell>
                <TableCell>
                  <Actor entry={entry} people={people} />
                </TableCell>
                <TableCell>
                  <p>{actionLabel(entry.action)}</p>
                  <p className="numeric text-xs text-muted-foreground">{entry.action}</p>
                </TableCell>
                <TableCell className="text-meta">
                  <Target entry={entry} people={people} />
                </TableCell>
                <TableCell>
                  <Badge variant={OUTCOME_TONE[entry.outcome] ?? "neutral"} className="capitalize">
                    {entry.outcome}
                  </Badge>
                </TableCell>
                <TableCell className="numeric max-w-32 truncate text-xs text-muted-foreground" title={entry.request_id ?? undefined}>
                  <span className="select-all">{entry.request_id ?? "-"}</span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <nav aria-label="Audit log pages" className="flex items-center justify-end gap-2">
        {before ? (
          <Button variant="outline" size="sm" asChild>
            <Link href="/admin/audit">Newest</Link>
          </Button>
        ) : null}
        {hasOlder ? (
          <Button variant="outline" size="sm" asChild>
            <Link href={`/admin/audit?before=${shown[shown.length - 1].id}`}>Older entries</Link>
          </Button>
        ) : null}
      </nav>
    </div>
  );
}

function TableSkeleton() {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Loading audit log">
      <Skeleton className="h-9 w-full" />
      {[0, 1, 2, 3, 4].map((i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}

export default async function Page({ searchParams }: PageProps<"/admin/audit">) {
  const user = await getCurrentUser();
  if (user.role !== "admin") {
    return (
      <PageContainer>
        <ForbiddenState />
      </PageContainer>
    );
  }
  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Audit log"
        description="Sign-ins, refusals and administrative actions, newest first. Entries cannot be edited or deleted."
      />
      <Suspense fallback={<TableSkeleton />}>
        <AuditTable searchParams={searchParams} />
      </Suspense>
    </PageContainer>
  );
}
