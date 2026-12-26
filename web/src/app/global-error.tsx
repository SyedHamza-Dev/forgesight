"use client";

import "./globals.css";

// Replaces the root layout when it fails, so it brings its own <html> and styles.
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  return (
    <html lang="en">
      <body className="flex min-h-dvh items-center justify-center bg-subtle p-6 font-sans text-sm text-foreground">
        <div className="max-w-sm space-y-3 text-center">
          <p className="font-medium">Something went wrong</p>
          <p className="text-muted-foreground">ForgeSight could not show this page. Try again in a moment.</p>
          {digest ? <p className="font-mono text-xs text-muted-foreground">Error {digest}</p> : null}
          <button
            type="button"
            onClick={() => retry()}
            className="h-8 rounded-md border border-border-strong bg-background px-3 font-medium shadow-xs hover:bg-muted"
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
