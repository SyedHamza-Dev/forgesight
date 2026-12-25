import Link from "next/link";

import { Wordmark } from "@/components/brand-mark";

// Replaced by the login redirect in step 1.5b.
export default function Home() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
      <Wordmark className="text-base" />
      <p className="max-w-sm text-sm text-muted-foreground">
        The web app is being built step by step. Sign-in arrives in the next step.
      </p>
      {process.env.NODE_ENV !== "production" ? (
        <Link href="/design" className="text-sm text-brand-text underline-offset-4 hover:underline">
          View the design system
        </Link>
      ) : null}
    </main>
  );
}
