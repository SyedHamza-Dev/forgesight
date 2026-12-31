import { Badge } from "@/components/ui/badge";
import { type Measured, UNUSUAL, compare } from "@/lib/alerts";
import { cn } from "@/lib/utils";

const withUnit = (shown: string | number, unit: string) => (unit === "%" ? `${shown}%` : `${shown} ${unit}`);

/** In percent of the scale, which starts at zero. */
const place = (value: number, { max }: Measured) => `${Math.min(100, Math.max(0, (value / max) * 100))}%`;

/** Filled from zero up to the value, like a fuel gauge, with a line at February's limit.
 * Decorative: the words say the same. */
export function RangeTrack({ measured, thin = false }: { measured: Measured; thin?: boolean }) {
  const { value, limit } = measured;
  return (
    <div className={cn("relative rounded-full bg-muted", thin ? "h-1.5" : "h-2.5")} aria-hidden>
      <div
        className={cn("absolute inset-y-0 left-0 rounded-full", compare(measured).outside ? "bg-warning" : "bg-brand")}
        style={{ width: place(value, measured) }}
      />
      {limit ? (
        <div
          className={cn(
            "absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground ring-card",
            thin ? "h-3.5 w-0.5 ring-1" : "h-5 w-0.5 ring-2",
          )}
          style={{ left: place(limit.value, measured) }}
        />
      ) : null}
    </div>
  );
}

/** The numbers under the track. A narrow card keeps only February's limit. */
function Ruler({ measured }: { measured: Measured }) {
  const { max, limit, unit } = measured;
  return (
    <div className="numeric relative h-4 text-[11px] leading-4 text-muted-foreground" aria-hidden>
      <span className="absolute left-0 hidden @min-[13rem]:block">0</span>
      {limit ? (
        <span
          className="absolute -translate-x-1/2 font-medium text-foreground"
          style={{ left: place(limit.value, measured) }}
        >
          {unit === "%" ? `${limit.shown}%` : limit.shown}
        </span>
      ) : null}
      <span className="absolute right-0 hidden @min-[13rem]:block">{withUnit(unit === "%" ? max * 100 : max, unit)}</span>
    </div>
  );
}

/** "Higher than normal: usually up to 13% in February". */
export function RangeVerdict({ measured }: { measured: Measured }) {
  const { outside, text } = compare(measured);
  const limit = measured.limit ? withUnit(measured.limit.shown, measured.unit) : null;
  return (
    <>
      <span className={cn("font-medium", outside ? "text-warning-text" : "text-foreground")}>{text}</span>
      {limit ? `: usually ${measured.key === "tank" ? `${limit} or more` : `up to ${limit}`} in February` : null}
    </>
  );
}

/** One measured value in two lines, where a whole gauge would be too much. Inside a <dl>. */
export function RangeLine({ measured }: { measured: Measured }) {
  const { outside, short } = compare(measured);
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-3">
        <dt className="min-w-0 flex-1 text-meta text-muted-foreground">{measured.label}</dt>
        <dd className="contents">
          <span className="display numeric text-lg leading-6 font-semibold whitespace-nowrap">
            {withUnit(measured.shown, measured.unit)}
          </span>
          <span className="flex w-14 justify-end">
            <Badge variant={outside ? "warning" : "neutral"}>{short}</Badge>
          </span>
        </dd>
      </div>
      <RangeTrack measured={measured} thin />
    </div>
  );
}

/** One measured value and whether it was usual: said in words, shown on its scale. */
export function RangeGauge({ measured }: { measured: Measured }) {
  const Icon = UNUSUAL[measured.key].icon;
  return (
    <section aria-label={measured.label} className="panel space-y-4 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-meta text-muted-foreground">{measured.label}</p>
          <p className="display numeric text-[1.75rem] leading-9 font-semibold">
            {measured.shown}
            <span className="text-sm font-normal tracking-normal text-muted-foreground">
              {measured.unit === "%" ? "%" : ` ${measured.unit}`}
            </span>
          </p>
        </div>
        <span
          className={cn(
            "flex size-9 shrink-0 items-center justify-center rounded-lg",
            compare(measured).outside ? "bg-warning-subtle text-warning-text" : "bg-muted text-muted-foreground",
          )}
        >
          <Icon className="size-4.5" strokeWidth={1.9} aria-hidden />
        </span>
      </div>
      <div className="@container space-y-1.5">
        <RangeTrack measured={measured} />
        <Ruler measured={measured} />
      </div>
      <p className="text-xs text-muted-foreground">
        <RangeVerdict measured={measured} />
      </p>
    </section>
  );
}
