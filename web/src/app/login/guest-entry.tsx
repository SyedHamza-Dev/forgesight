"use client";

import { ArrowRight, CircleAlert, Info, Loader2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { ApiError, api } from "@/lib/api";
import { safeNext } from "@/lib/login-url";
import type { User } from "@/lib/types";

/** The free server sleeps when nobody visits, and needs about a minute to wake up. */
const PATIENCE_MS = 120_000;
const AGAIN_MS = 3000;
/** After this long, say why nothing happens yet. */
const EXPLAIN_MS = 2500;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Asks until the server is awake. An answer that will not change by waiting is passed on at once. */
async function enter() {
  const until = Date.now() + PATIENCE_MS;
  for (;;) {
    try {
      return await api<User>("/auth/guest", { method: "POST" });
    } catch (error) {
      const asleep = error instanceof ApiError && (error.status === 0 || error.status >= 500);
      if (!asleep || Date.now() > until) throw error;
    }
    await wait(AGAIN_MS);
  }
}

/** The way into the public demonstration: one button, no account. */
export function GuestEntry() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const expired = params.get("expired") === "1";
  const [state, setState] = useState<"idle" | "entering" | "waking">("idle");
  const [failure, setFailure] = useState<string | null>(null);

  // Wakes the server while the visitor still reads. The answer does not matter.
  useEffect(() => {
    fetch("/api/auth/me").catch(() => undefined);
  }, []);

  async function start() {
    setFailure(null);
    setState("entering");
    const slow = setTimeout(() => setState("waking"), EXPLAIN_MS);
    try {
      await enter();
      router.replace(next);
      router.refresh();
    } catch (error) {
      setFailure(
        error instanceof ApiError && error.status === 429
          ? error.message
          : "The demonstration does not answer. Try again in a few minutes.",
      );
      setState("idle");
    } finally {
      clearTimeout(slow);
    }
  }

  const busy = state !== "idle";
  return (
    <div className="space-y-5">
      {failure ? (
        <p role="alert" className="flex gap-2 rounded-md bg-critical-subtle px-3 py-2 text-sm text-critical-text">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {failure}
        </p>
      ) : expired ? (
        <p role="status" className="flex gap-2 rounded-md bg-info-subtle px-3 py-2 text-sm text-info-text">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          Your visit ended after a while without use. You can go on looking.
        </p>
      ) : null}
      <p className="text-sm text-pretty text-muted-foreground">
        See the compressor as it was on 15 July 2020, with an air leak under way. No account needed, and nothing you click
        can break it.
      </p>
      <Button size="lg" className="w-full" onClick={start} disabled={busy}>
        {busy ? <Loader2 className="animate-spin" aria-hidden /> : null}
        {busy ? "Opening" : "Look around"}
        {busy ? null : <ArrowRight data-icon="inline-end" aria-hidden />}
      </Button>
      <p role="status" className="min-h-10 text-meta text-pretty text-muted-foreground">
        {state === "waking"
          ? "The free server was asleep and is waking up. This can take a minute."
          : "The AI explanations were written beforehand on a laptop. This server does not run the model."}
      </p>
    </div>
  );
}
