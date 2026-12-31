import { ChartCard } from "@/components/charts/chart-card";
import { formatValue } from "@/components/charts/format";
import { type Band, type Point, type Series, TimeSeriesChart } from "@/components/charts/time-series-chart";
import { Fold, InnerFold } from "@/components/fold";
import { RangeLine } from "@/components/range-gauge";
import { When } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DETECTORS, alertHeadline, featureLabel, formatFeature, measured } from "@/lib/alerts";
import type { AlertDetail, Detector } from "@/lib/types";

const WINDOW = 5 * 60_000;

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

function OutsideEnvelope({ alert }: { alert: AlertDetail }) {
  const peak = alert.peak_window;
  if (!peak) return <p className="text-sm text-muted-foreground">No scored window inside the alert.</p>;
  if (peak.outside_envelope === null) {
    return (
      <p className="text-sm text-muted-foreground">
        The limits of model {alert.model_version} are not available, so the values outside them cannot be listed.
      </p>
    );
  }
  const when = <When value={peak.window_start} />;
  if (peak.outside_envelope.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        In the most unusual five minutes ({when}) every value alone was inside February&apos;s range; the score comes
        from their combination.
      </p>
    );
  }
  return (
    <div className="space-y-2">
      <h3 className="font-medium">Every value outside February&apos;s range</h3>
      <p className="text-meta text-muted-foreground">
        In the most unusual five minutes, {when}. The range covers 99% of February. In brackets: the sensor&apos;s name
        in the dataset.
      </p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="pl-0">What was measured</TableHead>
            <TableHead className="text-right max-sm:pr-0">Then</TableHead>
            <TableHead className="pr-0 text-right max-sm:hidden">February</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {peak.outside_envelope.map((o) => (
            <TableRow key={o.feature} className="hover:bg-transparent">
              <TableCell className="h-11 pl-0 whitespace-normal">
                {featureLabel(o.feature)}
                {/* A phone has no room for a third column. */}
                <span className="numeric block text-xs text-muted-foreground sm:hidden">
                  February: {formatFeature(o.feature, o.low, o.high)}
                </span>
              </TableCell>
              <TableCell className="numeric h-11 text-right font-medium max-sm:pr-0">{formatFeature(o.feature, o.value)}</TableCell>
              <TableCell className="numeric h-11 pr-0 text-right text-muted-foreground max-sm:hidden">
                {formatFeature(o.feature, o.low, o.high)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Why the detectors raised the alert: in words first, the scores for engineers. */
export function ModelEstimate({ alert, bands }: { alert: AlertDetail; bands: Band[] }) {
  const scores = scorePoints(alert);
  const detectors = (Object.keys(DETECTORS) as Detector[]).filter((d) =>
    d === "rule_baseline" ? true : alert.windows.some((w) => w.forest_score !== null),
  );
  return (
    <Fold
      title="Model estimate"
      summary="Why ForgeSight raised this alert: the readings were unlike February's."
    >
      <div className="max-w-[70ch] space-y-2">
        {alert.unusual?.length ? <p className="font-medium">{alertHeadline(alert).sentence}.</p> : null}
        <p className="text-pretty">
          ForgeSight learned from February what is normal for this machine. Every five minutes it scores how different
          the readings are from that. Three unusual scores in a row raise an alert. A score is an estimate, not a
          measurement.
        </p>
      </div>
      {alert.facts ? (
        <div className="@container space-y-4">
          <dl className="grid gap-x-10 gap-y-5 @min-[60rem]:grid-cols-3">
            {measured(alert.facts).map((m) => (
              <RangeLine key={m.key} measured={m} />
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">Black line: February&rsquo;s limit</p>
        </div>
      ) : null}
      <InnerFold title="For engineers" summary="The scores over time, and every value outside February's range.">
        <p className="text-meta text-muted-foreground">
          {DETECTORS[alert.detector].label} scored <span className="numeric">{formatValue(alert.peak_score, 3)}</span> at
          its highest; from <span className="numeric">{formatValue(alert.threshold, 3)}</span>, the dashed line, a score
          counts as unusual. Computed from the readings by model {alert.model_version}, one score per 5-minute window.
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
      </InnerFold>
    </Fold>
  );
}
