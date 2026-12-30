import { Info, SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AutoRefresh } from "@/components/auto-refresh";
import { ChartCard } from "@/components/charts/chart-card";
import { formatValue } from "@/components/charts/format";
import { type Band, type Point, type Series, TimeSeriesChart } from "@/components/charts/time-series-chart";
import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { Timestamp, formatUtc } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DETECTORS, NOT_A_DIAGNOSIS, STATUS, featureLabel, formatDuration, formatFeature } from "@/lib/alerts";
import { MOTOR_CURRENT, OIL_TEMPERATURE } from "@/lib/sensors";
import { NotFound, getCurrentUser, serverApi } from "@/lib/server/session";
import type { AlertDetail, Detector, InvestigationSummary, SeriesResponse } from "@/lib/types";

import { PRESSURE_SERIES, duration, toPoints } from "../../machines/[id]/trends";
import { Investigations } from "./investigations";
import { Review } from "./review";

export const metadata: Metadata = { title: "Alert" };

const REFRESH_SECONDS = 10;
const HOUR = 3600_000;
const WINDOW = 5 * 60_000;
const READING_BUCKETS = 150;

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3" aria-label={title}>
      <div className="space-y-0.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  );
}

function AlertNotFound() {
  return (
    <EmptyState
      icon={SearchX}
      title="Alert not found"
      description="This alert does not exist, or it is on a machine that is not assigned to you."
    />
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
  const own = detector === alert.detector;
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
      meta={own ? <Badge variant="neutral">Raised this alert</Badge> : null}
      note={`${DETECTORS[detector].description} One point per 5-minute window; the dashed line is the threshold.`}
    >
      <TimeSeriesChart
        data={data}
        series={series}
        unit=""
        digits={3}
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
    <>
      <ChartCard title="Pressure" unit="bar" series={PRESSURE_SERIES} data={data} digits={2} note={`Average per ${bucket}.`}>
        <TimeSeriesChart
          data={data}
          series={PRESSURE_SERIES}
          unit="bar"
          digits={2}
          bands={bands}
          syncId="alert"
          label={`Compressor (TP2) and reservoir pressure in bar around the alert, average per ${bucket}.`}
        />
      </ChartCard>
      <div className="grid items-start gap-3 lg:grid-cols-2">
        {[MOTOR_CURRENT, OIL_TEMPERATURE].map((m) => {
          const lines: Series[] = [{ key: m.key, name: m.label, color: "var(--series-1)" }];
          return (
            <ChartCard
              key={m.key}
              title={m.label}
              unit={m.unit}
              series={lines}
              data={data}
              digits={m.digits}
              band
              note={`Line: average per ${bucket}. Shaded: lowest to highest reading.`}
            >
              <TimeSeriesChart
                data={data}
                series={lines}
                unit={m.unit}
                digits={m.digits}
                band
                bands={bands}
                syncId="alert"
                label={`${m.label} in ${m.unit} around the alert, average and range per ${bucket}.`}
              />
            </ChartCard>
          );
        })}
      </div>
    </>
  );
}

function Compared({ outside, children }: { outside: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-start gap-2">
      <Badge variant={outside ? "warning" : "neutral"} className="mt-0.5 w-28">
        {outside ? "Outside February" : "Within February"}
      </Badge>
      <span>{children}</span>
    </li>
  );
}

/** Plain sentences built by code from the measured facts. */
function InShort({ alert }: { alert: AlertDetail }) {
  const facts = alert.facts;
  if (!facts) return null;
  const feb = facts.february;
  const pct = (share: number) => `${Math.round(share * 100)}%`;
  const span = formatDuration(alert.started_at, alert.ended_at);
  return (
    <section aria-label="In short" className="space-y-2 rounded-md border bg-background p-4">
      <h2 className="text-sm font-semibold">In short</h2>
      <ul className="space-y-2 text-sm">
        <Compared outside={feb !== null && facts.load_share > feb.load_share_high}>
          Over {span}, the compressor ran under load <strong className="numeric">{pct(facts.load_share)}</strong> of the
          time
          {feb ? (
            <>
              ; in February a typical hour had <span className="numeric">{pct(feb.load_share_median)}</span> under load,
              and almost every hour at most <span className="numeric">{pct(feb.load_share_high)}</span>
            </>
          ) : null}
          .
        </Compared>
        <Compared outside={feb !== null && facts.oil_max_c > feb.oil_max_high_c}>
          The oil reached <strong className="numeric">{formatValue(facts.oil_max_c, 1)} °C</strong>
          {feb ? (
            <>
              ; in February the hottest reading of a 5-minute window stayed at or below{" "}
              <span className="numeric">{formatValue(feb.oil_max_high_c, 1)} °C</span>
            </>
          ) : null}
          .
        </Compared>
        <Compared outside={feb !== null && facts.reservoirs_min_bar < feb.reservoirs_min_low_bar}>
          The lowest reservoir pressure was <strong className="numeric">{formatValue(facts.reservoirs_min_bar, 2)} bar</strong>
          {feb ? (
            <>
              ; in February the lowest reading of a 5-minute window stayed at or above{" "}
              <span className="numeric">{formatValue(feb.reservoirs_min_low_bar, 2)} bar</span>
            </>
          ) : null}
          .
        </Compared>
      </ul>
      <p className="text-xs text-muted-foreground">
        Measured by code from {facts.readings.toLocaleString("en-US")} readings between the first and the last high
        window. February limits leave out the most extreme 0.5% of its 5-minute windows at each end; the typical hour
        is the median.
      </p>
    </section>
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
  if (peak.outside_envelope.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        At the highest-scoring window (<Timestamp value={peak.window_start} seconds={false} />) every feature was
        inside February&apos;s range; the score comes from the combination of features.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        Highest-scoring window, starting <Timestamp value={peak.window_start} seconds={false} />. Features outside
        the range of February&apos;s windows (0.5th to 99.5th percentile).
      </p>
      <div className="overflow-hidden rounded-md border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Feature</TableHead>
              <TableHead className="text-right">Value</TableHead>
              <TableHead className="text-right">February range</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {peak.outside_envelope.map((o) => (
              <TableRow key={o.feature}>
                <TableCell>
                  <p>{featureLabel(o.feature)}</p>
                  <p className="numeric text-xs text-muted-foreground">{o.feature}</p>
                </TableCell>
                <TableCell className="numeric text-right text-meta">{formatFeature(o.feature, o.value)}</TableCell>
                <TableCell className="numeric text-right text-meta text-muted-foreground">
                  {formatFeature(o.feature, o.low)} to {formatFeature(o.feature, o.high)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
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
  const user = await getCurrentUser();
  const investigations = await serverApi<InvestigationSummary[]>(`/investigations?alert_id=${alert.id}`).catch(
    (error: unknown) => {
      // The machine assignment can be removed between the two requests.
      if (error instanceof NotFound) return [];
      throw error;
    },
  );
  const engineer = user.role === "engineer" || user.role === "admin";

  const start = new Date(Date.parse(alert.started_at) - HOUR).toISOString();
  const end = new Date(Date.parse(alert.ended_at) + HOUR).toISOString();
  const machinePath = `/machines/${encodeURIComponent(alert.machine_id)}`;
  let series: SeriesResponse | null = null;
  try {
    const query = new URLSearchParams({ start, end, buckets: String(READING_BUCKETS) });
    series = await serverApi<SeriesResponse | null>(`${machinePath}/series?${query}`);
  } catch (error) {
    // The machine assignment can be removed between the two requests.
    if (!(error instanceof NotFound)) throw error;
  }
  const sameRun = series !== null && series.replay_run_id === alert.replay_run_id;

  const bands: Band[] = [
    { from: Date.parse(alert.started_at), to: Date.parse(alert.ended_at), label: "Alert: first to last high window", tone: "alert" },
  ];
  const scores = scorePoints(alert);
  const detectors = (Object.keys(DETECTORS) as Detector[]).filter((d) =>
    d === "rule_baseline" ? true : alert.windows.some((w) => w.forest_score !== null),
  );
  const period = `${formatUtc(start, { seconds: false })} to ${formatUtc(end, { seconds: false })}`;

  return (
    <div className="space-y-8">
      <AutoRefresh seconds={REFRESH_SECONDS} />
      <PageHeader
        title={`${DETECTORS[alert.detector].label} alert`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <Link href={machinePath} className="numeric underline underline-offset-2">
              {alert.machine_id}
            </Link>
            <span>raised at dataset time</span>
            <Timestamp value={alert.raised_at} seconds={false} />
          </span>
        }
        actions={
          <>
            <Badge variant={alert.active ? "critical" : "neutral"}>{alert.active ? "Active" : "Cleared"}</Badge>
            <Badge variant={STATUS[alert.status].tone}>{STATUS[alert.status].label}</Badge>
          </>
        }
      />
      <div role="note" className="flex items-start gap-2 rounded-md border border-info/40 bg-info-subtle px-4 py-3 text-sm text-info-text">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>{NOT_A_DIAGNOSIS}</p>
      </div>
      <InShort alert={alert} />

      <dl className="grid gap-x-6 gap-y-3 rounded-md border bg-background p-4 sm:grid-cols-3">
        <Fact label="First high window started">
          <Timestamp value={alert.started_at} seconds={false} />
        </Fact>
        <Fact label="Raised (third high window in a row)">
          <Timestamp value={alert.raised_at} seconds={false} />
        </Fact>
        <Fact label="Last high window ended">
          <Timestamp value={alert.ended_at} seconds={false} />
        </Fact>
        <Fact label="Cleared">
          {alert.cleared_at ? <Timestamp value={alert.cleared_at} seconds={false} /> : "Not yet: the alert is active"}
        </Fact>
        <Fact label="High for">
          <span className="numeric">{formatDuration(alert.started_at, alert.ended_at)}</span>
        </Fact>
        <Fact label="Replay run">
          <span className="numeric text-xs break-all">{alert.replay_run_id}</span>
        </Fact>
      </dl>

      <Section title="Observed readings" description={`Dataset time ${period}: one hour before the alert to one hour after.`}>
        {sameRun && series ? (
          <Readings series={series} bands={bands} />
        ) : (
          <p className="rounded-md border border-dashed border-border-strong px-4 py-6 text-sm text-muted-foreground">
            The readings of this alert&apos;s replay run are not shown: only the machine&apos;s latest replay run can
            be charted.
          </p>
        )}
      </Section>

      <Section
        title="Model estimate"
        description={`Model ${alert.model_version}. Scores are computed by code from the readings; they are estimates, not measurements.`}
      >
        <dl className="grid gap-x-6 gap-y-3 rounded-md border bg-background p-4 sm:grid-cols-3">
          <Fact label="Detector">{DETECTORS[alert.detector].label}</Fact>
          <Fact label="Peak score">
            <span className="numeric">{formatValue(alert.peak_score, 3)}</span>
          </Fact>
          <Fact label="Threshold">
            <span className="numeric">{formatValue(alert.threshold, 3)}</span>
          </Fact>
        </dl>
        {scores.length ? (
          detectors.map((d) => <ScoreChart key={d} detector={d} alert={alert} data={scores} bands={bands} />)
        ) : (
          <p className="text-sm text-muted-foreground">No window scores are stored for this alert.</p>
        )}
        <OutsideEnvelope alert={alert} />
      </Section>

      <Section
        title="Investigations"
        description="Evidence collected by code for this alert, with an explanation written by a local language model."
      >
        <div className="rounded-md border bg-background p-4">
          <Investigations alertId={alert.id} investigations={investigations} canStart={engineer} />
        </div>
      </Section>

      <Section title="Review">
        <div className="rounded-md border bg-background p-4">
          <Review alert={alert} canResolve={engineer} />
        </div>
      </Section>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading alert">
      <Skeleton className="h-12 w-64" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-48 w-full" />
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
