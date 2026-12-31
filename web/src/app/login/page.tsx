import type { Metadata } from "next";
import { Suspense } from "react";

import { Wordmark } from "@/components/brand-mark";
import { ReplayNotice } from "@/components/replay-notice";
import { DATASET_URL } from "@/lib/sensors";

import { GuestEntry } from "./guest-entry";
import { LeakReplay } from "./leak-replay";
import { LoginForm } from "./login-form";

/** Read while building: a demonstration on the internet has no accounts to sign in to (ADR-0016). */
const PUBLIC_DEMO = process.env.PUBLIC_DEMO === "true";

export const metadata: Metadata = { title: PUBLIC_DEMO ? "ForgeSight" : "Sign in" };

/**
 * Says what this is before asking who you are. On a phone the form sits between the headline and
 * the replay; from laptop size on it has its own column.
 */
export default function LoginPage() {
  return (
    <main className="grid flex-1 grid-rows-[auto_auto_1fr] lg:grid-cols-[minmax(0,1fr)_25rem] lg:grid-rows-[auto_1fr] xl:grid-cols-[minmax(0,1fr)_29rem]">
      {/* One sheet of glass behind both dark parts, so the light does not break between them. */}
      <div className="glass hidden lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:block" aria-hidden />

      <section className="glass flex flex-col gap-6 px-5 pt-5 pb-7 sm:px-8 sm:pt-8 lg:col-start-1 lg:row-start-1 lg:gap-9 lg:bg-transparent lg:bg-none lg:pb-0 xl:px-14 xl:pt-10 short:gap-4 short:pt-6">
        <Wordmark />
        <div className="@container animate-rise space-y-3">
          <h1 className="display text-[1.875rem] leading-[1.08] font-semibold sm:text-[min(5.9cqw,3.25rem)] short:text-[min(4.1cqw,2.25rem)]">
            When a compressor acts strange, <span className="sm:block short:inline">find out why.</span>
          </h1>
          <p className="max-w-[70ch] text-base text-pretty text-stage-muted">
            ForgeSight replays sensor data from a metro train&rsquo;s air compressor, points out what is unusual
            and gathers the evidence. An engineer makes the decision.
          </p>
        </div>
      </section>

      <section className="flex flex-col justify-center gap-7 bg-card px-5 py-8 sm:px-8 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:px-12">
        <div className="mx-auto w-full max-w-sm space-y-6">
          <h2 className="display text-2xl font-semibold">{PUBLIC_DEMO ? "See it for yourself" : "Sign in"}</h2>
          {/* Both read the URL (?next, ?expired), which is only known per request. */}
          <Suspense fallback={<div className="h-60" />}>{PUBLIC_DEMO ? <GuestEntry /> : <LoginForm />}</Suspense>
          {PUBLIC_DEMO ? null : (
            <p className="text-meta text-muted-foreground">Accounts are created by an administrator.</p>
          )}
        </div>
        <ReplayNotice className="mx-auto w-full max-w-sm" />
      </section>

      <section className="glass flex flex-col gap-6 px-5 py-8 sm:px-8 lg:col-start-1 lg:row-start-2 lg:justify-end lg:bg-transparent lg:bg-none xl:px-14 xl:pb-10 short:gap-3 short:pt-2 short:pb-4">
        <LeakReplay className="animate-rise [animation-delay:120ms] short:max-w-[clamp(42rem,(100dvh-25rem)*3.74,46rem)]" />
        <p className="text-xs text-stage-muted">
          A real event: the air leak reported on 15 July 2020 in the public{" "}
          <a href={DATASET_URL} className="underline underline-offset-2 hover:text-stage-foreground" target="_blank" rel="noreferrer">
            MetroPT-3 dataset
          </a>{" "}
          (CC BY 4.0).
        </p>
      </section>
    </main>
  );
}
