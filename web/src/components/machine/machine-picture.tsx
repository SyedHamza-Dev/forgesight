import { useId } from "react";

import { cn } from "@/lib/utils";

import type { TankTrend } from "./frames";

/** What the picture shows at one moment. Every number is a reading, or a share of a time bucket. */
export type MachineState = {
  /** Share of the moment the compressor ran under load, 0 to 1. */
  load: number;
  motorOn: boolean;
  oilC: number;
  tankBar: number;
  panelBar: number;
  /** Share of the moment the second drying tower was in use, 0 to 1. */
  towerTwo: number;
  /** The tank pressure is below its normal range. */
  tankLow: boolean;
  /** Whether the pressure in the tank rises or falls. */
  trend?: TankTrend | null;
};

export type Part = "motor" | "compressor" | "separator" | "dryer" | "panel" | "tank";

/** The picture's coordinates: x from 60 to 1130, y from 98 to 384. */
const VIEW = { x: 60, y: 98, width: 1070, height: 286 };

/** Centre of each part, as a percentage of the picture's width. */
export const PART_X: Record<Part, number> = {
  motor: pct(188),
  compressor: pct(362),
  separator: pct(500),
  dryer: pct(644),
  panel: pct(770),
  tank: pct(945),
};

function pct(x: number) {
  return ((x - VIEW.x) / VIEW.width) * 100;
}

/** The gauge and the pressure bar both end above the highest pressure in the data. */
const TANK_MAX_BAR = 11;
const GAUGE_MAX_BAR = 12;

const BLADES = [0, 60, 120, 180, 240, 300];
const BOLTS = [0, 45, 90, 135, 180, 225, 270, 315];
const FINS = Array.from({ length: 10 }, (_, i) => 136 + i * 12);
const TOWERS = [604, 684];

/** The tank's window, and the air behind it: rows of bubbles, each with its own spacing and pace. */
const WINDOW = { x: 846, y: 229, width: 200, height: 72 };
const BUBBLES = [
  { y: 239, size: 3, step: 26, seconds: 1.05 },
  { y: 248, size: 4.2, step: 38, seconds: 1.3 },
  { y: 257, size: 2.6, step: 22, seconds: 0.95 },
  { y: 266, size: 4.6, step: 46, seconds: 1.45 },
  { y: 275, size: 3, step: 30, seconds: 1.15 },
  { y: 284, size: 3.8, step: 34, seconds: 1.25 },
  { y: 293, size: 2.6, step: 24, seconds: 1 },
];
const OUTLET = ["M1072 265H1122"];

const PIPES = [
  "M322 190V150",
  "M402 190V160H452V214H474",
  "M500 170V128H684V172",
  "M604 128V172",
  "M604 318V334H770V150H900V200",
  "M684 318V334",
  ...OUTLET,
];

/** The way the air takes: only through the tower in use, and out to the train. */
function airPath(towerTwo: boolean) {
  const x = towerTwo ? 684 : 604;
  return ["M402 182V160H452V214H472", `M500 168V128H${x}V167`, `M${x} 323V334H770V265`, "M770 195V150H900V191"];
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

function Defs({ id }: { id: string }) {
  const stops = (list: [number, string, number?][]) =>
    list.map(([offset, color, opacity]) => (
      <stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity ?? 1} />
    ));
  return (
    <defs>
      {/* Steel seen from the side: upright cylinders, then lying ones. */}
      <linearGradient id={`${id}v`}>
        {stops([[0, "#2c3a45"], [0.1, "#5d707d"], [0.3, "#dbe5ea"], [0.42, "#b3c1ca"], [0.74, "#5c6f7c"], [1, "#2a3842"]])}
      </linearGradient>
      <linearGradient id={`${id}h`} x2="0" y2="1">
        {stops([[0, "#6b7e8a"], [0.15, "#e6eef2"], [0.33, "#b3c1ca"], [0.7, "#586c78"], [1, "#293740"]])}
      </linearGradient>
      <linearGradient id={`${id}box`} x2="0.3" y2="1">
        {stops([[0, "#b7c5ce"], [0.45, "#7d909c"], [1, "#43555f"]])}
      </linearGradient>
      <linearGradient id={`${id}base`} x2="0" y2="1">
        {stops([[0, "#3a4c57"], [1, "#1d2a32"]])}
      </linearGradient>
      <radialGradient id={`${id}glass`} cx="0.38" cy="0.3" r="0.8">
        {stops([[0, "#2b4452"], [0.6, "#14232c"], [1, "#0b151b"]])}
      </radialGradient>
      <linearGradient id={`${id}air`} x2="0" y2="1">
        {stops([[0, "oklch(0.9 0.08 205)"], [0.5, "oklch(0.78 0.115 207)"], [1, "oklch(0.62 0.11 214)"]])}
      </linearGradient>
      <linearGradient id={`${id}low`} x2="0" y2="1">
        {stops([[0, "oklch(0.88 0.11 75)"], [0.5, "oklch(0.77 0.16 62)"], [1, "oklch(0.62 0.15 52)"]])}
      </linearGradient>
      <radialGradient id={`${id}heat`}>
        {stops([[0, "oklch(0.75 0.19 52)", 0.95], [0.55, "oklch(0.68 0.19 42)", 0.5], [1, "oklch(0.6 0.19 35)", 0]])}
      </radialGradient>
      <radialGradient id={`${id}shadow`}>{stops([[0, "#000", 0.45], [1, "#000", 0]])}</radialGradient>
      <radialGradient id={`${id}inflow`}>{stops([[0, "#fff", 0.85], [0.45, "#d8fbff", 0.35], [1, "#d8fbff", 0]])}</radialGradient>
      <clipPath id={`${id}window`}>
        <rect {...WINDOW} rx={WINDOW.height / 2} />
      </clipPath>
    </defs>
  );
}

function Pipes({
  paths,
  width,
  color,
  ...props
}: { paths: string[]; width: number; color: string } & React.SVGProps<SVGGElement>) {
  return (
    <g stroke={color} strokeWidth={width} strokeLinejoin="round" {...props}>
      {paths.map((path) => (
        <path key={path} d={path} />
      ))}
    </g>
  );
}

/** The air in the tank. A shade slides over the part above the pressure, so the air never stretches. */
function TankAir({
  state,
  url,
  paused,
}: {
  state: MachineState;
  url: (name: string) => string;
  paused?: "paused";
}) {
  const level = WINDOW.width * clamp(state.tankBar / TANK_MAX_BAR);
  const filling = state.trend === "filling";
  const { x, y, width, height } = WINDOW;
  return (
    <g clipPath={url("window")}>
      <rect x={x} y={y} width={width} height={height} fill={url(state.tankLow ? "low" : "air")} />
      {/* Always there, fast and bright while more air comes in than goes out. */}
      {[false, true].map((fast) => (
        <g
          key={String(fast)}
          stroke="#fff" strokeLinecap="round"
          opacity={fast ? (filling ? 0.95 : 0) : 0.38}
          className="transition-opacity duration-500"
        >
          {BUBBLES.map((row, i) => (
            <path
              key={row.y}
              // Rows start apart, so that the bubbles never line up in columns.
              d={`M${x - row.step - ((i * (fast ? 17 : 11)) % row.step)} ${row.y}H${x + width}`}
              strokeWidth={row.size} strokeDasharray={`0.1 ${row.step - 0.1}`}
              className="animate-flow"
              style={{
                "--flow": -row.step,
                animationDuration: `${fast ? row.seconds * 0.55 : row.seconds * 3.2}s`,
                animationPlayState: paused,
              } as React.CSSProperties}
            />
          ))}
        </g>
      ))}
      <ellipse
        cx="900" cy={y} rx="58" ry="40" fill={url("inflow")} opacity={filling ? 1 : 0}
        className="transition-opacity duration-500"
      />
      <g className="transition-transform duration-300 ease-linear" style={{ transform: `translateX(${level}px)` }}>
        <rect x={x} y={y} width={width} height={height} fill="#0d181f" />
        <rect x={x - 1.5} y={y} width="3" height={height} fill="#fff" opacity={filling ? 0.95 : 0.45} className="transition-opacity duration-500" />
      </g>
      <path
        d={[2, 4, 6, 8, 10].map((bar) => `M${x + (width * bar) / TANK_MAX_BAR} ${y + height - 11}v11`).join("")}
        stroke="#0d181f" strokeOpacity="0.55" strokeWidth="1.5"
      />
    </g>
  );
}

/**
 * The air compressor, drawn from the dataset's description: motor, compressor, cyclonic
 * separator, two drying towers, pneumatic panel and reservoir. It is a picture of the readings,
 * not of the real unit's shape. Decorative for assistive technology: the values stand next to it
 * as text.
 *
 * Two layers: the machine itself, and above it only what moves, so the browser repaints little.
 */
export function MachinePicture({
  state,
  moving,
  highlight,
  className,
}: {
  state: MachineState;
  /** Whether the rotor turns and the air flows. False for a picture of a moment that is over. */
  moving: boolean;
  highlight?: Part | null;
  className?: string;
}) {
  const id = useId();
  const url = (name: string) => `url(#${id}${name})`;
  const towerTwo = state.towerTwo >= 0.5;
  const air = airPath(towerTwo);
  const heat = clamp((state.oilC - 66) / 20);
  const viewBox = `${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`;
  const part = (name: Part) =>
    cn(
      "transition-[opacity,filter] duration-300",
      highlight && (highlight === name ? "drop-shadow-[0_0_10px_var(--air)]" : "opacity-45"),
    );
  const paused = moving ? undefined : "paused";

  return (
    <div className={cn("relative", className)} aria-hidden>
      <svg viewBox={viewBox} fill="none" className="block h-auto w-full overflow-visible">
        <Defs id={id} />
        <ellipse cx="430" cy="368" rx="410" ry="15" fill={url("shadow")} />
        <ellipse cx="945" cy="368" rx="180" ry="13" fill={url("shadow")} />
        <circle cx="362" cy="262" r="140" fill={url("heat")} opacity={heat * 0.5} className="transition-opacity duration-500" />

        {/* Skid */}
        <rect x="78" y="346" width="704" height="13" rx="3" fill={url("base")} stroke="#5a6d78" strokeOpacity="0.7" />
        <path d="M110 359v7M250 359v7M430 359v7M610 359v7M752 359v7" stroke="#2c3b45" strokeWidth="16" />

        <Pipes paths={PIPES} width={15} color="#566a76" />
        <Pipes paths={PIPES} width={10.5} color="#14222a" />
        <g opacity={state.load} className="transition-opacity duration-300">
          <Pipes paths={air} width={16} color="var(--air)" opacity={0.1} />
          <Pipes paths={air} width={9.5} color="var(--air)" opacity={0.3} />
        </g>

        {/* Air intake filter */}
        <g className={part("compressor")}>
          <rect x="292" y="122" width="60" height="42" rx="7" fill={url("v")} />
          <path d="M292 134h60M292 144h60M292 154h60" stroke="#1d2a33" strokeOpacity="0.45" strokeWidth="3.5" />
          <rect x="286" y="114" width="72" height="10" rx="4" fill={url("h")} />
        </g>

        <g className={part("motor")}>
          <rect x="118" y="222" width="150" height="112" rx="10" fill={url("h")} />
          <path d={FINS.map((x) => `M${x} 224v108`).join("")} stroke="#1b2831" strokeOpacity="0.5" strokeWidth="3.5" />
          <path d={FINS.map((x) => `M${x + 3.5} 224v108`).join("")} stroke="#fff" strokeOpacity="0.18" strokeWidth="1.5" />
          <path d="M118 230H104a14 14 0 0 0-14 14v68a14 14 0 0 0 14 14h14z" fill={url("h")} />
          <path d="M118 226v104" stroke="#1b2831" strokeOpacity="0.7" strokeWidth="2" />
          <rect x="164" y="202" width="56" height="24" rx="4" fill={url("box")} />
          <path d="M164 211h56" stroke="#1b2831" strokeOpacity="0.4" />
          <path d="M132 334h30v12h-36zM224 334h30l6 12h-36z" fill="#33444f" />
          <rect x="268" y="252" width="20" height="52" fill={url("h")} />
          <rect x="262" y="242" width="8" height="72" rx="2" fill={url("h")} />
        </g>

        <g className={part("compressor")}>
          <rect x="286" y="188" width="152" height="158" rx="18" fill={url("box")} />
          <rect
            x="286" y="188" width="152" height="158" rx="18"
            fill={url("heat")} opacity={heat * 0.8} className="transition-opacity duration-500"
          />
          <rect x="287" y="189" width="150" height="156" rx="17" stroke="#fff" strokeOpacity="0.25" />
          <rect x="309" y="182" width="26" height="10" rx="2" fill={url("v")} />
          <rect x="389" y="182" width="26" height="10" rx="2" fill={url("v")} />
          <circle cx="362" cy="268" r="62" fill="#42555f" stroke="#d3dfe6" strokeOpacity="0.55" strokeWidth="2" />
          <circle cx="362" cy="268" r="52" fill={url("glass")} stroke="#0a1319" strokeWidth="2" />
          <circle cx="362" cy="268" r="51" fill={url("heat")} opacity={heat * 0.6} className="transition-opacity duration-500" />
          <g fill="#22313a" stroke="#d3dfe6" strokeOpacity="0.4">
            {BOLTS.map((angle) => (
              <circle key={angle} cx="362" cy="211" r="3" transform={`rotate(${angle} 362 268)`} />
            ))}
          </g>
        </g>

        <g className={part("separator")}>
          <path d="M480 292l-10 54M520 292l10 54M500 322v24" stroke="#4c5f6a" strokeWidth="5" />
          <path d="M474 184q0-14 26-14t26 14v86l-16 44h-20l-16-44z" fill={url("v")} />
          <path d="M474 200h52M474 270h52" stroke="#1b2831" strokeOpacity="0.45" strokeWidth="2" />
          <rect x="490" y="314" width="20" height="8" rx="2" fill={url("v")} />
        </g>

        <g className={part("dryer")}>
          {TOWERS.map((x, i) => (
            <g key={x} transform={`translate(${x - 604} 0)`}>
              <path d="M578 186q0-18 26-18t26 18v118q0 18-26 18t-26-18z" fill={url("v")} />
              <path d="M578 192h52M578 298h52" stroke="#1b2831" strokeOpacity="0.45" strokeWidth="2" />
              <rect x="595" y="207" width="18" height="76" rx="9" fill="#101c24" stroke="#1b2831" strokeOpacity="0.6" />
              <rect
                x="598" y="210" width="12" height="70" rx="6"
                fill={url("air")}
                opacity={towerTwo === (i === 1) ? 0.4 + 0.6 * state.load : 0}
                className="transition-opacity duration-300"
              />
            </g>
          ))}
        </g>

        <g className={part("panel")}>
          <rect x="740" y="196" width="60" height="68" rx="9" fill={url("box")} stroke="#fff" strokeOpacity="0.2" />
          <circle cx="770" cy="230" r="22" fill="#0f1b22" stroke="#d6e1e7" strokeWidth="2.5" />
          <path d="M755.3 238.5a17 17 0 1 1 29.4 0" stroke="#5b6f7b" strokeWidth="2.5" strokeLinecap="round" />
          <path
            d="M770 230v-14" stroke="#fff" strokeWidth="2.5" strokeLinecap="round"
            className="transition-transform duration-300 ease-linear"
            style={{
              transformOrigin: "770px 230px",
              transform: `rotate(${-120 + 240 * clamp(state.panelBar / GAUGE_MAX_BAR)}deg)`,
            }}
          />
          <circle cx="770" cy="230" r="3" fill="#e9f0f3" />
        </g>

        <g className={part("tank")}>
          <path d="M850 330h30l8 30h-46zM1010 330h30l8 30h-46z" fill={url("base")} stroke="#5a6d78" strokeOpacity="0.6" />
          <rect x="818" y="196" width="254" height="138" rx="64" fill={url("h")} />
          <path d="M878 197v136M1012 197v136" stroke="#1b2831" strokeOpacity="0.3" strokeWidth="2" />
          <rect x="888" y="191" width="24" height="9" rx="2" fill={url("v")} />
          <rect
            x={WINDOW.x - 6} y={WINDOW.y - 6} width={WINDOW.width + 12} height={WINDOW.height + 12} rx={WINDOW.height / 2 + 6}
            fill="#0d181f" stroke="#1b2831" strokeOpacity="0.9" strokeWidth="2"
          />
        </g>
      </svg>

      <svg viewBox={viewBox} fill="none" className="absolute inset-0 h-auto w-full overflow-visible">
        <g opacity={state.load * (highlight ? 0.3 : 1)} className="transition-opacity duration-300">
          <Pipes
            paths={air} width={4.5} color="var(--air)" strokeDasharray="2 14" strokeLinecap="round"
            className="animate-flow" style={{ animationPlayState: paused }}
          />
        </g>
        {/* Air leaves for the train all the time; it shows when no more comes in than goes out. */}
        <g
          opacity={state.trend && state.trend !== "filling" ? (highlight ? 0.3 : 1) : 0}
          className="transition-opacity duration-500"
        >
          <Pipes
            paths={OUTLET} width={4.5} color="var(--air)" strokeDasharray="2 14" strokeLinecap="round"
            className="animate-flow" style={{ animationPlayState: paused }}
          />
        </g>
        <g className={part("tank")}>
          <TankAir state={state} url={url} paused={paused} />
        </g>
        <g className={part("compressor")}>
          <g
            fill="#a9bac4"
            className="animate-rotor"
            style={{ transformOrigin: "362px 268px", animationPlayState: state.motorOn ? paused : "paused" }}
          >
            {BLADES.map((angle) => (
              <path
                key={angle}
                transform={`translate(362 268) rotate(${angle})`}
                d="M6 -4C16 -22 32 -36 43 -20C36 -14 20 -8 6 4Z"
              />
            ))}
          </g>
          <circle cx="362" cy="268" r="12" fill="#7d909c" stroke="#1b2831" strokeOpacity="0.5" />
          <circle cx="362" cy="268" r="4" fill="#22313a" />
          <path d="M326 236a50 50 0 0 1 40-16" stroke="#fff" strokeOpacity="0.35" strokeWidth="4" strokeLinecap="round" />
        </g>
      </svg>
    </div>
  );
}
