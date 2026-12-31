import {
  Ban,
  BookOpen,
  ChevronDown,
  Fan,
  KeyRound,
  LogIn,
  LogOut,
  type LucideIcon,
  Plug,
  ScanSearch,
  ScrollText,
  ShieldQuestion,
  Siren,
  TriangleAlert,
  UserCog,
  Wrench,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState, ForbiddenState } from "@/components/states";
import { formatClock, formatDay, formatUtc } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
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
  "credential.create": "Ingest key created",
  "credential.revoke": "Ingest key revoked",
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

const ICONS: Record<string, LucideIcon> = {
  "auth.login": LogIn,
  "auth.logout": LogOut,
  auth: Plug,
  permission: ShieldQuestion,
  user: UserCog,
  credential: KeyRound,
  machine: Fan,
  alert: Siren,
  document: BookOpen,
  investigation: ScanSearch,
  ticket: Wrench,
};

function actionLabel(action: string): string {
  if (action.startsWith("user.set_role.")) return `Role set to ${action.slice("user.set_role.".length)}`;
  return ACTIONS[action] ?? action;
}

type People = Map<string, ManagedUser>;

function actorName(entry: Entry, people: People): string {
  if (entry.actor_type === "anonymous") return "Not signed in";
  if (entry.actor_type === "cli") return "Command line";
  const person = entry.actor_id ? people.get(entry.actor_id) : undefined;
  return person?.display_name ?? `${entry.actor_type} ${entry.actor_id ?? ""}`.trim();
}

function Target({ entry, people }: { entry: Entry; people: People }) {
  const { resource_type: type, resource_id: id } = entry;
  if (!type || !id) return null;
  if (type === "user") return people.get(id)?.display_name ?? `user ${id}`;
  // Sign-ins store a hash of the typed email, never the email itself. It says something only
  // when nobody was signed in.
  if (type === "email_sha256") {
    if (entry.actor_type === "user") return null;
    return (
      <>
        Email hash <span className="code">{id.slice(0, 8)}</span>
      </>
    );
  }
  return <span className="code">{id}</span>;
}

/** Only what did not go through is marked, so it stands out. */
function OutcomeMark({ outcome }: { outcome: Entry["outcome"] }) {
  if (outcome === "allowed") return <span className="sr-only">Allowed</span>;
  return outcome === "denied" ? (
    <Badge variant="critical">
      <Ban aria-hidden /> Denied
    </Badge>
  ) : (
    <Badge variant="warning">
      <TriangleAlert aria-hidden /> Failed
    </Badge>
  );
}

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd className="break-all">{children}</dd>
    </div>
  );
}

function EntryRow({ entry, people }: { entry: Entry; people: People }) {
  const Icon = ICONS[entry.action] ?? ICONS[entry.action.split(".")[0]] ?? ScrollText;
  const person = entry.actor_type === "user" && entry.actor_id ? people.get(entry.actor_id) : undefined;
  return (
    <li>
      <details className="group">
        <summary className="grid min-h-11 list-none grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center gap-x-4 px-5 py-2 transition-colors outline-none hover:bg-subtle focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:ring-inset md:grid-cols-[2.75rem_1.125rem_minmax(0,1.7fr)_minmax(0,1fr)_5.5rem_1rem] [&::-webkit-details-marker]:hidden">
          <time dateTime={entry.occurred_at} className="numeric text-meta text-muted-foreground">
            {formatClock(entry.occurred_at)}
          </time>
          <Icon className="hidden size-4.5 text-muted-foreground md:block" strokeWidth={1.8} aria-hidden />
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
            <span className="font-medium">{actionLabel(entry.action)}</span>
            <span className="truncate text-meta text-muted-foreground">
              <Target entry={entry} people={people} />
            </span>
          </span>
          <span className="truncate text-meta text-muted-foreground max-md:col-start-2 max-md:row-start-2">
            {actorName(entry, people)}
          </span>
          <span className="justify-self-end max-md:col-start-3 max-md:row-start-1 md:justify-self-start">
            <OutcomeMark outcome={entry.outcome} />
          </span>
          <ChevronDown
            className="hidden size-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180 md:block"
            aria-hidden
          />
        </summary>
        <dl className="grid gap-x-8 gap-y-3 bg-subtle px-5 py-4 text-meta sm:grid-cols-2 md:pl-[7.125rem] lg:grid-cols-3">
          <Detail term="Time">
            <span className="numeric">{formatUtc(entry.occurred_at)}</span>
          </Detail>
          <Detail term="Action">
            <span className="code">{entry.action}</span>
          </Detail>
          {person ? <Detail term="Email">{person.email}</Detail> : null}
          {entry.resource_type ? (
            <Detail term="Target">
              <span className="code">
                {entry.resource_type} {entry.resource_id}
              </span>
            </Detail>
          ) : null}
          <Detail term="Request ID">
            <span className="code select-all">{entry.request_id ?? "None"}</span>
          </Detail>
        </dl>
      </details>
    </li>
  );
}

function parseBefore(value: string | string[] | undefined): number | null {
  const n = typeof value === "string" ? Number(value) : NaN;
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

async function AuditList({ before }: { before: number | null }) {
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
      <div className="panel">
        <EmptyState
          icon={ScrollText}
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
      </div>
    );
  }

  const days = Map.groupBy(shown, (entry) => formatDay(entry.occurred_at));
  return (
    <div className="space-y-6">
      {[...days].map(([day, items]) => (
        <section key={day} aria-label={day} className="space-y-2.5">
          <h2 className="text-meta font-medium text-muted-foreground">{day}</h2>
          <ul className="panel divide-y overflow-hidden">
            {items.map((entry) => (
              <EntryRow key={entry.id} entry={entry} people={people} />
            ))}
          </ul>
        </section>
      ))}
      {before || hasOlder ? (
        <nav aria-label="Audit log pages" className="flex items-center justify-center gap-2">
          {before ? (
            <Button variant="outline" asChild>
              <Link href="/admin/audit">Newest</Link>
            </Button>
          ) : null}
          {hasOlder ? (
            <Button variant="outline" asChild>
              <Link href={`/admin/audit?before=${shown[shown.length - 1].id}`}>Older entries</Link>
            </Button>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="panel divide-y" aria-busy="true" aria-label="Loading audit log">
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <div key={i} className="flex h-10.5 items-center gap-4 px-5">
          <Skeleton className="h-4 w-10" />
          <Skeleton className="h-4 w-56" />
        </div>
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
  const before = parseBefore((await searchParams).before);
  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="Audit log"
        description="Who did what, newest first, in UTC. Entries cannot be edited or deleted."
      />
      <Suspense key={before} fallback={<ListSkeleton />}>
        <AuditList before={before} />
      </Suspense>
    </PageContainer>
  );
}
