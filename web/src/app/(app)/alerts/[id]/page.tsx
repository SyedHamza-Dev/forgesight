import { ChevronRight, SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AlertStatusBadge } from "@/components/alert-items";
import { AutoRefresh } from "@/components/auto-refresh";
import { ChartCard } from "@/components/charts/chart-card";
import { formatValue } from "@/components/charts/format";
import { type Band, type Point, type Series, TimeSeriesChart } from "@/components/charts/time-series-chart";
import { Fold } from "@/components/fold";
import { type Frame, framesFrom } from "@/components/machine/frames";
import { type Chapter, MachineStage } from "@/components/machine/machine-stage";
import { PageHeader, Section } from "@/components/page-header";
import { RangeGauge } from "@/components/range-gauge";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { When, formatClock, formatDay } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  DETECTORS,
  NOT_A_DIAGNOSIS,
  OUTCOMES,
  alertHeadline,
  featureLabel,
  formatDuration,
  formatFeature,
  measured,
} from "@/lib/alerts";
import { EXPLANATION_STATUS } from "@/lib/investigations";
import { MOTOR_CURRENT, OIL_TEMPERATURE } from "@/lib/sensors";
import { NotFound, getCurrentUser, serverApi } from "@/lib/server/session";
import type { AlertDetail, Detector, February, InvestigationSummary, SeriesResponse } from "@/lib/types";

import { PRESSURE_SERIES, duration, toPoints } from "../../machines/[id]/trends";
import { AlertActions, StartInvestigation } from "./actions";

export const metadata: Metadata = { title: "Alert" };

const REFRESH_SECONDS = 10;
const HOUR = 3600_000;
const WINDOW = 5 * 60_000;
const READING_BUCKETS = 240;

function AlertNotFound() {
  return (
    <div className="panel">
      <EmptyState
        icon={SearchX}
        title="Alert not found"
        description="This alert does not exist, or it is on a machine that is not assigned to you."
      />
    </div>
  );
}

/** What happened when, found by code in the readings and the alert's own times. */
function chaptersOf(alert: AlertDetail, frames: Frame[], february: February | null): Chapter[] {
  const started = Date.parse(alert.started_at);
  const raised = Date.parse(alert.raised_at);
  const ended = Date.parse(alert.ended_at);
  const focus = alert.unusual?.includes("load") ? ("activity" as const) : undefined;
  const chapters: Chapter[] = [];
  if (frames[0].t < started - WINDOW) {
    chapters.push({ t: frames[0].t, label: "Before", text: "The hour before the alert." });
    chapters.push({ t: started, label: "Unusual", text: "The readings turn unusual.", focus });
  } else {
    const silence = alert.facts?.silence_before;
    const gap = silence ? `${formatDuration(silence.start, silence.end)} without any` : "a gap";
    const text = `The readings start here, after ${gap}. They are unusual from the first minute.`;
    chapters.push({ t: frames[0].t, label: "Unusual", text, focus });
  }
  const raise = "Three unusual 5-minute windows in a row: ForgeSight raises the alert.";
  if (alert.active) {
    chapters.push({ t: raised, label: "Raised", text: raise, focus });
  } else if (ended - raised >= WINDOW) {
    chapters.push({ t: raised, label: "Raised", text: raise, focus });
    chapters.push({ t: ended, label: "After", text: "The readings are no longer unusual." });
  } else {
    chapters.push({ t: raised, label: "Raised", text: `${raise} It ends here too.` });
  }
  // The first time a value leaves its usual range during the alert, not when it already had.
  const crossing = (outside: (f: Frame) => boolean) => {
    const i = frames.findIndex((f) => f.t >= started && f.t < ended && outside(f));
    return i > 0 && !outside(frames[i - 1]) ? frames[i].t : null;
  };
  if (february) {
    const oil = crossing((f) => f.oilC > february.oil_max_high_c);
    if (oil) {
      chapters.push({ t: oil, label: "Hot oil", text: `The oil passes ${february.oil_max_high_c.toFixed(0)} °C, hotter than in February.` });
    }
    const tank = crossing((f) => f.tankBar < february.reservoirs_min_low_bar);
    if (tank) {
      chapters.push({ t: tank, label: "Low tank", text: `The tank falls below ${february.reservoirs_min_low_bar.toFixed(1)} bar, lower than in February.` });
    }
  }
  return chapters.sort((a, b) => a.t - b.t);
}

function Unusualness({ alert }: { alert: AlertDetail }) {
  if (!alert.facts) return null;
  return (
    <Section
      title="What was unusual"
      description={`Measured during the alert. The black line is February's limit; the detectors learned from that month. ${NOT_A_DIAGNOSIS}`}
    >
      <div className="grid gap-4 md:grid-cols-3">
        {measured(alert.facts).map((m) => (
          <RangeGauge key={m.key} measured={m} />
        ))}
      </div>
    </Section>
  );
}

/** One point per scored window; a missing window becomes a null point so the line breaks. */
function scorePoints(alert: AlertDetail): Point[] {
  const points: Point[] = [];
  let previous: number | null = null;
  for (const w of alert.windows) {
    const t = Date.parse(w.window_start);
    if (previous !== null && t - previous > WINDOW) {
      points.push({ t: previous + WINDOW, rule_baseline: null, isolation_forest: null });
    }
    points.push({ t, rule_baseline: w.rule_score, isolation_forest: w.forest_score });
    previous = t;
  }
  return points;
}

function ScoreChart({ detector, alert, data, bands }: { detector: Detector; alert: AlertDetail; data: Point[]; bands: Band[] }) {
  const threshold = alert.thresholds[detector];
  const series: Series[] = [{ key: detector, name: `${DETECTORS[detector].label} score`, color: "var(--series-1)" }];
  // Keep the threshold line inside the axis even when every score is far below it.
  const values = data.map((p) => p[detector]).filter((v): v is number => typeof v === "number");
  const domain: [number, number] | undefined =
    threshold === undefined ? undefined : [Math.min(...values, threshold), Math.max(...values, threshold)];
  return (
    <ChartCard
      title={`${DETECTORS[detector].label} score`}
      unit=""
      series={series}
      data={data}
      digits={3}
      meta={detector === alert.detector ? <Badge variant="neutral">Raised this alert</Badge> : null}
      note={DETECTORS[detector].description}
    >
      <TimeSeriesChart
        data={data}
        series={series}
        unit=""
        digits={3}
        height={170}
        domain={domain}
        threshold={threshold === undefined ? undefined : { value: threshold, label: "Threshold" }}
        bands={bands}
        syncId="alert"
        label={`${DETECTORS[detector].label} score per 5-minute window around the alert${threshold === undefined ? "" : `, threshold ${formatValue(threshold, 3)}`}.`}
      />
    </ChartCard>
  );
}

function Readings({ series, bands }: { series: SeriesResponse; bands: Band[] }) {
  const data = toPoints(series);
  const bucket = duration(series.bucket_seconds);
  return (
    <div className="grid items-start gap-4 xl:grid-cols-3">
      <ChartCard title="Pressure" unit="bar" series={PRESSURE_SERIES} data={data} digits={2}>
        <TimeSeriesChart
          data={data}
          series={PRESSURE_SERIES}
          unit="bar"
          digits={2}
          height={170}
          bands={bands}
          syncId="alert"
          label={`Compressor (TP2) and reservoir pressure in bar around the alert, average per ${bucket}.`}
        />
      </ChartCard>
      {[MOTOR_CURRENT, OIL_TEMPERATURE].map((m) => {
        const lines: Series[] = [{ key: m.key, name: m.label, color: "var(--series-1)" }];
        return (
          <ChartCard key={m.key} title={m.label} unit={m.unit} series={lines} data={data} digits={m.digits} band>
            <TimeSeriesChart
              data={data}
              series={lines}
              unit={m.unit}
              digits={m.digits}
              height={170}
              band
              bands={bands}
              syncId="alert"
              label={`${m.label} in ${m.unit} around the alert, average and range per ${bucket}.`}
            />
          </ChartCard>
        );
      })}
    </div>
  );
}

function OutsideEnvelope({ alert }: { alert: AlertDetail }) {
  const peak = alert.peak_window;
  if (!peak) return <p className="text-sm text-muted-foreground">No scored window inside the alert.</p>;
  if (peak.outside_envelope === null) {
    return (
      <p className="text-sm text-muted-foreground">
        The limits of model {alert.model_version} are not available, so the features outside them cannot be listed.
      </p>
    );
  }
  const when = <When value={peak.window_start} />;
  if (peak.outside_envelope.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        In the highest-scoring window ({when}) every feature was inside February&apos;s range; the score comes from
        their combination.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <h3 className="font-medium">Features outside February&apos;s range</h3>
      <p className="text-meta text-muted-foreground">In the highest-scoring window, {when}. The range covers 99% of February.</p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-0">Feature</TableHead>
            <TableHead className="text-right">Value</TableHead>
            <TableHead className="pr-0 text-right">February</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {peak.outside_envelope.map((o) => (
            <TableRow key={o.feature} className="hover:bg-transparent">
              <TableCell className="h-11 pl-0">{featureLabel(o.feature)}</TableCell>
              <TableCell className="numeric h-11 text-right font-medium">{formatFeature(o.feature, o.value)}</TableCell>
              <TableCell className="numeric h-11 pr-0 text-right text-muted-foreground">
                {formatFeature(o.feature, o.low)} to {formatFeature(o.feature, o.high)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function ModelEstimate({ alert, bands }: { alert: AlertDetail; bands: Band[] }) {
  const scores = scorePoints(alert);
  const detectors = (Object.keys(DETECTORS) as Detector[]).filter((d) =>
    d === "rule_baseline" ? true : alert.windows.some((w) => w.forest_score !== null),
  );
  return (
    <Fold
      title="Model estimate"
      summary={
        <>
          {DETECTORS[alert.detector].label} scored <span className="numeric">{formatValue(alert.peak_score, 3)}</span> at
          its highest; from <span className="numeric">{formatValue(alert.threshold, 3)}</span> it counts as unusual.
        </>
      }
    >
      <p className="text-meta text-muted-foreground">
        Scores are computed from the readings by model {alert.model_version}, one per 5-minute window. They are
        estimates, not measurements.
      </p>
      {scores.length ? (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {detectors.map((d) => (
            <ScoreChart key={d} detector={d} alert={alert} data={scores} bands={bands} />
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">No window scores are stored for this alert.</p>
      )}
      <OutsideEnvelope alert={alert} />
      <p className="text-xs text-muted-foreground">
        Replay run <span className="code whitespace-nowrap">{alert.replay_run_id}</span>
      </p>
    </Fold>
  );
}

function Investigations({ alertId, items, engineer }: { alertId: number; items: InvestigationSummary[]; engineer: boolean }) {
  if (items.length === 0) return null;
  return (
    <Section title="Investigations" actions={engineer ? <StartInvestigation alertId={alertId} again /> : null}>
      <ul className="panel divide-y overflow-hidden">
        {items.map((i) => (
          <li key={i.id}>
            <Link
              href={`/investigations/${i.id}`}
              className="group flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3.5 transition-colors outline-none hover:bg-subtle focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:ring-inset"
            >
              <span className="font-medium">Investigation {i.id}</span>
              <span className="text-meta text-muted-foreground">
                {i.created_by}, <When value={i.created_at} />
              </span>
              <Badge variant={EXPLANATION_STATUS[i.explanation_status].tone} className="ml-auto">
                {EXPLANATION_STATUS[i.explanation_status].short}
              </Badge>
              <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Review({ review }: { review: AlertDetail["review"] }) {
  if (!review.acknowledged_at && !review.resolved_at) return null;
  return (
    <Section title="Review">
      <div className="panel space-y-3 p-5">
        {review.resolved_at ? (
          <div className="space-y-1">
            <p className="font-medium">{review.outcome ? OUTCOMES[review.outcome].label : "Resolved"}</p>
            <p className="max-w-[70ch] whitespace-pre-wrap">{review.note}</p>
            <p className="text-meta text-muted-foreground">
              Resolved by {review.resolved_by ?? "an unknown user"}, <When value={review.resolved_at} />
            </p>
          </div>
        ) : null}
        {review.acknowledged_at ? (
          <p className="text-meta text-muted-foreground">
            Acknowledged by {review.acknowledged_by ?? "an unknown user"}, <When value={review.acknowledged_at} />
          </p>
        ) : null}
      </div>
    </Section>
  );
}

async function AlertView({ id }: { id: number }) {
  let alert: AlertDetail;
  try {
    alert = await serverApi<AlertDetail>(`/alerts/${id}`);
  } catch (error) {
    if (error instanceof NotFound) return <AlertNotFound />;
    throw error;
  }
  const start = new Date(Date.parse(alert.started_at) - HOUR).toISOString();
  const end = new Date(Date.parse(alert.ended_at) + HOUR).toISOString();
  // The alert's own replay run, whichever one the other pages show now.
  const query = new URLSearchParams({ start, end, buckets: String(READING_BUCKETS), run: alert.replay_run_id });
  // The machine assignment can be removed between the two requests.
  const unlessGone = <T,>(instead: T) => (error: unknown) => {
    if (error instanceof NotFound) return instead;
    throw error;
  };
  const [user, investigations, series] = await Promise.all([
    getCurrentUser(),
    serverApi<InvestigationSummary[]>(`/investigations?alert_id=${alert.id}`).catch(unlessGone([])),
    serverApi<SeriesResponse | null>(`/machines/${encodeURIComponent(alert.machine_id)}/series?${query}`).catch(unlessGone(null)),
  ]);
  const engineer = user.role === "engineer" || user.role === "admin";
  const frames = series ? framesFrom(series) : [];
  const february = alert.facts?.february ?? null;
  const period = { from: Date.parse(alert.started_at), to: Date.parse(alert.ended_at), label: "Alert" };
  const bands: Band[] = [{ ...period, tone: "alert" }];

  return (
    <div className="space-y-8">
      <AutoRefresh seconds={REFRESH_SECONDS} />
      <PageHeader
        back={{ href: "/alerts", label: "Alerts" }}
        title={alertHeadline(alert).sentence}
        description={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span>
              <When value={alert.started_at} /> to {formatClock(alert.ended_at)}
              {formatDay(alert.started_at) === formatDay(alert.ended_at) ? "" : ` on ${formatDay(alert.ended_at)}`} (
              {formatDuration(alert.started_at, alert.ended_at)}), noticed by {DETECTORS[alert.detector].label}
            </span>
            <span className="flex gap-1.5">
              <AlertStatusBadge status={alert.status} />
              <Badge variant={alert.active ? "critical" : "neutral"}>{alert.active ? "Active" : "Cleared"}</Badge>
            </span>
          </div>
        }
        actions={<AlertActions alert={alert} engineer={engineer} latestInvestigation={investigations[0]?.id ?? null} />}
      />

      {frames.length ? (
        <section aria-label="Replay of the alert" className="glass animate-rise rounded-2xl p-5 shadow-md sm:p-7">
          <MachineStage
            frames={frames}
            limits={february && { oilHighC: february.oil_max_high_c, tankLowBar: february.reservoirs_min_low_bar }}
            chapters={chaptersOf(alert, frames, february)}
            shade={[period]}
            autoPlay
            seconds={18}
            rest={(period.from + period.to) / 2}
            playLabel="Play the alert"
          />
        </section>
      ) : null}

      <Unusualness alert={alert} />
      <Investigations alertId={alert.id} items={investigations} engineer={engineer} />
      <Review review={alert.review} />

      <Section
        title="Observed readings"
        description={
          series && frames.length
            ? `One hour before the alert to one hour after. Lines are averages per ${duration(series.bucket_seconds)}; shading runs from the lowest to the highest reading.`
            : undefined
        }
      >
        {series && frames.length ? (
          <Readings series={series} bands={bands} />
        ) : (
          <p className="panel px-5 py-6 text-sm text-muted-foreground">
            The readings of this alert&rsquo;s replay run are not stored any more.
          </p>
        )}
      </Section>
      <ModelEstimate alert={alert} bands={bands} />
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-8" aria-busy="true" aria-label="Loading alert">
      <div className="space-y-3">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-8 w-[32rem] max-w-full" />
        <Skeleton className="h-4 w-72" />
      </div>
      <div className="glass h-[30rem] rounded-2xl opacity-90" />
    </div>
  );
}

export default async function AlertPage({ params }: PageProps<"/alerts/[id]">) {
  const { id } = await params;
  const alertId = /^[1-9]\d{0,14}$/.test(id) ? Number(id) : null;
  return (
    <PageContainer>
      {alertId === null ? (
        <AlertNotFound />
      ) : (
        <Suspense fallback={<DetailSkeleton />}>
          <AlertView id={alertId} />
        </Suspense>
      )}
    </PageContainer>
  );
}
