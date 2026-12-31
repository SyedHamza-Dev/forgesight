import { type Measured, UNUSUAL, compare } from "@/lib/alerts";
import { cn } from "@/lib/utils";

/** The value on its scale, over February's usual range. Decorative: the words say the same. */
export function RangeTrack({ measured, thin = false }: { measured: Measured; thin?: boolean }) {
  const { value, scale, usual } = measured;
  const { outside } = compare(measured);
  const at = (v: number) => Math.min(100, Math.max(0, ((v - scale[0]) / (scale[1] - scale[0])) * 100));
  return (
    <div className={cn("relative rounded-full bg-muted", thin ? "h-1" : "h-2")} aria-hidden>
      {usual ? (
        <div
          className="absolute inset-y-0 rounded-full bg-brand/45"
          style={{ left: `${at(usual[0])}%`, right: `${100 - at(usual[1])}%` }}
        />
      ) : null}
      <div
        className={cn(
          "absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-card",
          thin ? "h-3 w-1 ring-2" : "h-5 w-1.5 ring-3",
          outside ? "bg-warning" : "bg-brand",
        )}
        style={{ left: `${at(value)}%` }}
      />
    </div>
  );
}

/** "Higher than in February, usually up to 13%". */
export function RangeVerdict({ measured }: { measured: Measured }) {
  const { outside, text } = compare(measured);
  return (
    <>
      <span className={cn("font-medium", outside ? "text-warning-text" : "text-foreground")}>{text}</span>
      {measured.usualText ? `, usually ${measured.usualText}` : null}
    </>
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
      <RangeTrack measured={measured} />
      <p className="text-xs text-muted-foreground">
        <RangeVerdict measured={measured} />
      </p>
    </section>
  );
}
