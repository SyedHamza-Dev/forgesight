import { Info, Loader2, SearchX, Sparkles, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AutoRefresh } from "@/components/auto-refresh";
import { formatValue } from "@/components/charts/format";
import { PageHeader } from "@/components/page-header";
import { PassageText, sectionAnchor } from "@/components/passage-text";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { Timestamp } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { DETECTORS } from "@/lib/alerts";
import { EXPLANATION_SECTIONS, EXPLANATION_STATUS, evidenceAnchor } from "@/lib/investigations";
import { NotFound, getCurrentUser, serverApi } from "@/lib/server/session";
import { TICKET_STATUS } from "@/lib/tickets";
import type {
  AlertDetail,
  EvidenceItem,
  EvidencePackage,
  Explanation,
  Investigation,
  TicketSummary,
} from "@/lib/types";
import { cn } from "@/lib/utils";

import { CreateTicket } from "./create-ticket";

export const metadata: Metadata = { title: "Investigation" };

const REFRESH_SECONDS = 5;

function InvestigationNotFound() {
  return (
    <EmptyState
      icon={SearchX}
      title="Investigation not found"
      description="This investigation does not exist, or it is on a machine that is not assigned to you."
    />
  );
}

/** A citation: links to the evidence item it names. */
function Cite({ id }: { id: string }) {
  return (
    <a
      href={`#${evidenceAnchor(id)}`}
      aria-label={`Evidence ${id}`}
      className="numeric rounded-xs bg-background px-1 text-xs ring-1 ring-border hover:ring-brand focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      {id}
    </a>
  );
}

function EvidenceRow({ item, children }: { item: EvidenceItem; children?: React.ReactNode }) {
  return (
    <li
      id={evidenceAnchor(item.id)}
      className="flex scroll-mt-20 items-start gap-3 px-1 py-2 text-sm target:rounded-sm target:bg-brand-subtle target:ring-2 target:ring-brand/40"
    >
      <span className="numeric mt-0.5 w-7 shrink-0 text-xs font-medium text-muted-foreground">{item.id}</span>
      <div className="min-w-0 flex-1 space-y-1">
        {item.text ? <p>{item.text}</p> : null}
        {children}
      </div>
    </li>
  );
}

function Block({
  title,
  meta,
  className,
  children,
}: {
  title: string;
  meta?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title} className={cn("rounded-md border", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-inherit px-4 py-2.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {meta}
      </div>
      <div className="space-y-4 p-4">{children}</div>
    </section>
  );
}

function Group({ title, empty, children }: { title: string; empty: string; children: React.ReactNode[] }) {
  return (
    <div className="space-y-1">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      {children.length ? <ul className="divide-y">{children}</ul> : <p className="text-sm text-muted-foreground">{empty}</p>}
    </div>
  );
}

function ObservedFacts({ evidence }: { evidence: EvidencePackage }) {
  return (
    <Block title="Observed facts">
      <Group title="Measured over the alert, compared with February" empty="No readings of the alert period are stored.">
        {evidence.facts.map((f) => (
          <EvidenceRow key={f.id} item={f}>
            {f.outside_february ? <Badge variant="warning">Outside February</Badge> : null}
          </EvidenceRow>
        ))}
      </Group>
      <Group title="Earlier alerts on the machine, in the 7 days before" empty="No earlier alert in the 7 days before.">
        {evidence.history.map((h) => (
          <EvidenceRow key={h.id} item={h} />
        ))}
      </Group>
      <Group title="Data quality over the alert" empty="Not checked.">
        {evidence.data_quality.map((q) => (
          <EvidenceRow key={q.id} item={q}>
            {q.problem ? <Badge variant="warning">Data problem</Badge> : null}
          </EvidenceRow>
        ))}
      </Group>
    </Block>
  );
}

function ModelEstimate({ evidence, alert }: { evidence: EvidencePackage; alert: AlertDetail | null }) {
  return (
    <Block
      title="Model estimate"
      className="border-dashed border-border-strong bg-subtle"
      meta={alert ? <span className="numeric text-xs text-muted-foreground">{alert.model_version}</span> : null}
    >
      <ul>
        <EvidenceRow item={evidence.alert} />
      </ul>
      {alert ? (
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted-foreground">Detector</dt>
            <dd>{DETECTORS[alert.detector].label}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Peak score</dt>
            <dd className="numeric">{formatValue(alert.peak_score, 3)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Threshold</dt>
            <dd className="numeric">{formatValue(alert.threshold, 3)}</dd>
          </div>
        </dl>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Scores are computed by code from the readings; they are estimates, not measurements.{" "}
        {alert ? (
          <Link href={`/alerts/${alert.id}`} className="underline underline-offset-2">
            The alert shows the readings and scores as charts.
          </Link>
        ) : null}
      </p>
    </Block>
  );
}

function Passages({ evidence }: { evidence: EvidencePackage }) {
  const search = evidence.search;
  return (
    <Block title="Document passages">
      {search ? (
        <div className="space-y-1 text-xs text-muted-foreground">
          <p>
            Found by meaning with {search.model}, similarity{" "}
            <span className="numeric">{formatValue(search.threshold, 2)}</span> or more, in documents every role may
            read. Searched for:
          </p>
          <ul className="list-disc pl-5">
            {search.questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {evidence.passages.length ? (
        <ul className="divide-y">
          {evidence.passages.map((p) => (
            <EvidenceRow key={p.id} item={{ id: p.id, text: "" }}>
              <Link
                href={`/knowledge/${encodeURIComponent(p.document_id)}#${sectionAnchor(p.section)}`}
                className="font-medium underline-offset-2 hover:underline"
              >
                {p.title}: {p.section}
              </Link>
              <p className="text-xs text-muted-foreground">
                <span className="numeric">{p.document_id}</span>, similarity{" "}
                <span className="numeric">{formatValue(p.score, 2)}</span>
              </p>
              <details>
                <summary className="w-fit cursor-pointer text-xs text-muted-foreground hover:text-foreground">
                  Show passage
                </summary>
                <div className="space-y-2 pt-2">
                  <PassageText text={p.text} />
                  <p className="text-xs text-muted-foreground">{p.label}</p>
                </div>
              </details>
            </EvidenceRow>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No passage was collected; see Missing evidence.</p>
      )}
    </Block>
  );
}

function Waiting({ explanation }: { explanation: Explanation }) {
  return (
    <div className="flex items-start gap-2 text-sm text-muted-foreground" aria-live="polite">
      <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" aria-hidden />
      <p>
        {explanation.status === "running"
          ? `${explanation.model ?? "The language model"} is writing the explanation. On this laptop's CPU that takes a minute or two.`
          : "Waiting for the worker to start the explanation. If it keeps waiting, the worker may not be running."}{" "}
        This page refreshes on its own; the evidence is complete without the explanation.
      </p>
    </div>
  );
}

function Written({ explanation, required }: { explanation: Explanation; required: string[] }) {
  const items = EXPLANATION_SECTIONS.flatMap((s) => explanation[s.key]);
  const cited = new Set(items.flatMap((i) => i.evidence));
  const uncited = required.filter((id) => !cited.has(id));
  return (
    <>
      {items.length ? (
        <div className="grid gap-x-8 gap-y-5 lg:grid-cols-2">
          {EXPLANATION_SECTIONS.filter((s) => explanation[s.key].length).map((s) => (
            <div key={s.key} className="space-y-1.5">
              <h3 className="text-xs font-medium text-muted-foreground">{s.title}</h3>
              <ul className="space-y-1.5 text-sm">
                {explanation[s.key].map((item, n) => (
                  <li key={n}>
                    {item.text}{" "}
                    <span className="inline-flex flex-wrap gap-1 align-baseline">
                      {item.evidence.map((id) => (
                        <Cite key={id} id={id} />
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No sentence of the answer passed code&apos;s checks.</p>
      )}
      {uncited.length ? (
        <div role="note" className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-subtle px-3 py-2 text-xs text-warning-text">
          <TriangleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <p>
            The explanation does not mention{" "}
            {uncited.map((id, n) => (
              <span key={id}>
                {n ? ", " : null}
                <Cite id={id} />
              </span>
            ))}
            , which code marked as important. Read them in the evidence.
          </p>
        </div>
      ) : null}
      <p className="border-t border-generated/20 pt-3 text-xs text-muted-foreground">
        Written by {explanation.model} (prompt {explanation.prompt_version})
        {explanation.finished_at ? (
          <>
            {" "}
            at <Timestamp value={explanation.finished_at} seconds={false} />
          </>
        ) : null}
        .{" "}
        {explanation.dropped === 0
          ? "Every sentence passed code's checks."
          : explanation.dropped === 1
            ? "1 sentence failed code's checks and is not shown."
            : `${explanation.dropped} sentences failed code's checks and are not shown.`}
      </p>
    </>
  );
}

function GeneratedExplanation({ explanation, required }: { explanation: Explanation; required: string[] }) {
  return (
    <Block
      title="Explanation"
      className="border-generated/30 bg-generated-subtle/60"
      meta={
        <Badge variant="generated">
          <Sparkles aria-hidden />
          Generated, not verified
        </Badge>
      }
    >
      {explanation.status === "done" ? (
        <Written explanation={explanation} required={required} />
      ) : explanation.status === "failed" ? (
        <p className="text-sm text-muted-foreground">{explanation.failure} The evidence is complete without it.</p>
      ) : (
        <Waiting explanation={explanation} />
      )}
      <p className="text-xs text-muted-foreground">
        Each sentence lists the evidence it rests on; select an ID to see it. Code removes sentences that cite nothing,
        cite unknown evidence, suggest a check without a document, or claim certainty.
      </p>
    </Block>
  );
}

function Missing({ evidence, explanation }: { evidence: EvidencePackage; explanation: Explanation }) {
  const items = [...evidence.missing];
  if (explanation.status === "failed" && explanation.failure) items.push(explanation.failure);
  return (
    <Block title="Missing evidence">
      {items.length ? (
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {items.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">Code found nothing missing from the evidence.</p>
      )}
    </Block>
  );
}

function TicketBlock({
  ticket,
  investigationId,
  canCreate,
}: {
  ticket: TicketSummary | undefined;
  investigationId: number;
  canCreate: boolean;
}) {
  return (
    <section
      aria-label="Ticket"
      className="flex flex-wrap items-center justify-between gap-3 rounded-md border px-4 py-3 text-sm"
    >
      {ticket ? (
        <>
          <Link href={`/tickets/${ticket.id}`} className="font-medium break-words underline-offset-2 hover:underline">
            Ticket {ticket.id}: {ticket.title}
          </Link>
          <Badge variant={TICKET_STATUS[ticket.status].tone}>{TICKET_STATUS[ticket.status].label}</Badge>
        </>
      ) : canCreate ? (
        <>
          <p>Does someone need to act on this?</p>
          <CreateTicket investigationId={investigationId} />
        </>
      ) : (
        <p className="text-muted-foreground">No ticket yet. Engineers and admins create tickets.</p>
      )}
    </section>
  );
}

async function InvestigationView({ id }: { id: number }) {
  let investigation: Investigation;
  try {
    investigation = await serverApi<Investigation>(`/investigations/${id}`);
  } catch (error) {
    if (error instanceof NotFound) return <InvestigationNotFound />;
    throw error;
  }
  let alert: AlertDetail | null = null;
  try {
    alert = await serverApi<AlertDetail>(`/alerts/${investigation.alert_id}`);
  } catch (error) {
    // The machine assignment can be removed between the two requests.
    if (!(error instanceof NotFound)) throw error;
  }
  const [user, tickets] = await Promise.all([
    getCurrentUser(),
    serverApi<TicketSummary[]>(`/tickets?investigation_id=${id}`),
  ]);
  const { package: evidence, explanation } = investigation;
  const status = EXPLANATION_STATUS[explanation.status];
  const waiting = explanation.status === "pending" || explanation.status === "running";

  return (
    <div className="space-y-6">
      {waiting ? <AutoRefresh seconds={REFRESH_SECONDS} /> : null}
      <PageHeader
        title={`Investigation ${investigation.id}`}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Link href={`/alerts/${investigation.alert_id}`} className="underline underline-offset-2">
              {alert ? `${DETECTORS[alert.detector].label} alert` : "Alert"} {investigation.alert_id}
            </Link>
            <span>on</span>
            <Link href={`/machines/${encodeURIComponent(investigation.machine_id)}`} className="numeric underline underline-offset-2">
              {investigation.machine_id}
            </Link>
            <span>started by {investigation.created_by}</span>
            <Timestamp value={investigation.created_at} seconds={false} />
          </span>
        }
        actions={<Badge variant={status.tone}>{status.short}</Badge>}
      />
      <div role="note" className="flex items-start gap-2 rounded-md border border-info/40 bg-info-subtle px-4 py-3 text-sm text-info-text">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>
          Code collected this evidence from the replayed data when the investigation started; it does not change. A
          local language model explains it, and code removes every sentence that fails its checks. Nothing here is a
          confirmed fault.
        </p>
      </div>
      <GeneratedExplanation explanation={explanation} required={evidence.required} />
      <TicketBlock ticket={tickets[0]} investigationId={investigation.id} canCreate={user.role !== "operator"} />
      <div className="space-y-3">
        <h2 className="text-base font-semibold">Evidence</h2>
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className="space-y-6">
            <ObservedFacts evidence={evidence} />
            <Missing evidence={evidence} explanation={explanation} />
          </div>
          <div className="space-y-6">
            <ModelEstimate evidence={evidence} alert={alert} />
            <Passages evidence={evidence} />
          </div>
        </div>
      </div>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading investigation">
      <Skeleton className="h-12 w-64" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

export default async function InvestigationPage({ params }: PageProps<"/investigations/[id]">) {
  const { id } = await params;
  const investigationId = /^[1-9]\d{0,14}$/.test(id) ? Number(id) : null;
  return (
    <PageContainer>
      {investigationId === null ? (
        <InvestigationNotFound />
      ) : (
        <Suspense fallback={<DetailSkeleton />}>
          <InvestigationView id={investigationId} />
        </Suspense>
      )}
    </PageContainer>
  );
}
