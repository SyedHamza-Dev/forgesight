"use client";

import type { Frame } from "@/components/machine/frames";
import { type Chapter, MachineStage } from "@/components/machine/machine-stage";

import excerpt from "./leak-excerpt.json";

/** Real readings (experiments/export_login_excerpt.py); times are shown as UTC. */
const FRAMES: Frame[] = excerpt.rows.map(([t, load, towerTwo, motorA, oilC, tankBar, panelBar]) => ({
  t: t * 1000,
  load,
  towerTwo,
  motorA,
  oilC,
  tankBar,
  panelBar,
}));

const at = (hour: number, minute: number) => Date.UTC(2020, 6, 15, hour, minute);

/** The reported failure window is from the dataset's page; the alert time from the evaluation. */
const LEAK = { from: at(14, 30), to: at(19, 0), label: "Reported air leak" };
const CHAPTERS: Chapter[] = [
  { t: at(13, 20), label: "Normal", text: "Normal: the compressor fills the tank, then rests until the pressure drops." },
  {
    t: at(14, 30),
    label: "Air leak starts",
    text: "An air leak starts. The compressor can no longer rest, and ForgeSight raises an alert.",
    focus: "activity",
  },
  {
    t: at(15, 30),
    label: "Oil runs hot",
    text: "An hour without a break: the oil is close to 90 °C.",
    focus: "oil",
  },
  {
    t: at(17, 15),
    label: "Pressure falls",
    text: "Air escapes faster than the compressor can pump it, and the tank runs low.",
    focus: "tank",
  },
  { t: at(18, 48), label: "Leak ends", text: "The leak ends. The tank fills within minutes, and the compressor rests again." },
];

/** The fourth reported failure in MetroPT-3, as the sign-in page's picture of what this is about. */
export function LeakReplay({ className }: { className?: string }) {
  return (
    <MachineStage
      frames={FRAMES}
      chapters={CHAPTERS}
      shade={[LEAK]}
      ambient
      autoPlay
      loop
      seconds={26}
      // Without motion: the moment that explains the most, a hot compressor and a low tank.
      rest={at(18, 20)}
      playLabel="Play the animation"
      className={className}
    />
  );
}
