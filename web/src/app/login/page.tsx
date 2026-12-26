import type { Metadata } from "next";
import { Suspense } from "react";

import { Wordmark } from "@/components/brand-mark";

import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="flex flex-1 items-center justify-center bg-subtle px-4 py-16">
      <div className="w-full max-w-sm space-y-6">
        <div className="space-y-4 text-center">
          <Wordmark className="justify-center text-base" />
          <div className="space-y-1">
            <h1 className="text-xl font-semibold tracking-tight">Sign in</h1>
            <p className="text-sm text-muted-foreground">
              Maintenance investigation for a replayed air compressor.
            </p>
          </div>
        </div>
        <div className="rounded-xl border bg-background p-6 shadow-sm">
          {/* The form reads the URL (?next, ?expired), which is only known per request. */}
          <Suspense fallback={<div className="h-56" />}>
            <LoginForm />
          </Suspense>
        </div>
        <p className="text-center text-xs text-muted-foreground">
          Accounts are created by an administrator. There is no self-registration.
        </p>
      </div>
    </main>
  );
}
