"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import { api } from "@/lib/api";
import type { LatestReading } from "@/lib/types";

import { type Frame, frameOf } from "./frames";

/** The worker stores what arrived about once a second, so asking more often finds nothing new. */
const ASK_MS = 1000;
/** A longer step between two readings is a gap in the data. */
const GAP_MS = 60_000;
/** At real speed a reading comes every 10 seconds. Without one for this long the machine rests. */
const QUIET_MS = 25_000;

/** Where a page's readings come from, for a page that follows them. */
export type Feed = {
  machineId: string;
  runId: string;
  /** Readings were arriving when the server made the page. */
  receiving: boolean;
  /** How much of the past the page keeps, in hours. */
  hours: number;
};

/**
 * The frames the server sent and, while readings arrive, every reading since: what is new is asked
 * for once a second while the tab is visible. The oldest frames make room for the newest. One
 * answer can hold the whole hour a page keeps, so nothing is missing after a long absence.
 */
export function useArrivingFrames(stored: Frame[], feed?: Feed): { frames: Frame[]; receiving: boolean } {
  const [arrived, setArrived] = useState<Frame[]>([]);
  const [quiet, setQuiet] = useState(false);
  const lastNews = useRef(0);
  const span = (feed?.hours ?? 0) * 3_600_000;

  const frames = useMemo(() => {
    if (arrived.length === 0) return stored;
    const all = [...stored.filter((f) => f.t < arrived[0].t), ...arrived];
    const start = all[all.length - 1].t - span;
    return all.filter((f) => f.t >= start);
  }, [stored, arrived, span]);

  const ask = useEffectEvent(async ({ machineId, runId }: Feed, isOver: () => boolean) => {
    const before = frames[frames.length - 1];
    const after = encodeURIComponent(new Date(before.t).toISOString());
    let readings: LatestReading[];
    try {
      readings = await api(`/machines/${encodeURIComponent(machineId)}/readings?after=${after}`);
    } catch {
      return; // The page's own refresh tells what is wrong.
    }
    if (isOver()) return;
    // Readings of a newer run come with the next refresh of the page, which shows that run.
    const mine = readings.filter((r) => r.replay_run_id === runId);
    if (mine.length === 0) {
      setQuiet(performance.now() - lastNews.current > QUIET_MS);
      return;
    }
    lastNews.current = performance.now();
    setQuiet(false);
    const news = mine.map((reading, i) => {
      const previous = i ? Date.parse(mine[i - 1].event_time) : before.t;
      return frameOf(reading, Date.parse(reading.event_time) - previous > GAP_MS);
    });
    const start = news[news.length - 1].t - span;
    setArrived((old) => [...old.filter((f) => f.t >= start && f.t < news[0].t), ...news]);
  });

  const { machineId, runId, receiving = false, hours } = feed ?? {};
  useEffect(() => {
    if (!receiving || !machineId || !runId || !hours) return;
    let over = false;
    let timer = 0;
    lastNews.current = performance.now();
    const next = async () => {
      const began = performance.now();
      if (document.visibilityState === "visible") {
        await ask({ machineId, runId, receiving, hours }, () => over);
      }
      if (!over) timer = window.setTimeout(next, Math.max(100, ASK_MS - (performance.now() - began)));
    };
    next();
    return () => {
      over = true;
      window.clearTimeout(timer);
    };
  }, [receiving, machineId, runId, hours]);

  return { frames, receiving: receiving && !quiet };
}
