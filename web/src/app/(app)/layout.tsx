import { type ReactNode, Suspense } from "react";

import { AppShell } from "@/components/shell/app-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { BackendUnavailable, getCurrentUser } from "@/lib/server/session";

import { BackendDown } from "./backend-down";

async function SignedInShell({ children }: { children: ReactNode }) {
  let user;
  try {
    user = await getCurrentUser();
  } catch (error) {
    // error.tsx does not cover its own segment's layout, so this case is handled here.
    // Redirects are not BackendUnavailable and pass through.
    if (error instanceof BackendUnavailable) return <BackendDown status={error.status} />;
    throw error;
  }
  return <AppShell user={user}>{children}</AppShell>;
}

function ShellFallback() {
  return (
    <div className="flex flex-1" aria-busy="true" aria-label="Loading">
      <div className="sticky top-8 hidden h-[calc(100dvh-2rem)] w-58 shrink-0 space-y-6 border-r bg-subtle p-5 md:block">
        <Skeleton className="h-5 w-28" />
        <div className="space-y-2">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
        </div>
      </div>
      <div className="flex-1" />
    </div>
  );
}

// The session is read per request, so it streams in behind a boundary (Cache Components).
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<ShellFallback />}>
      <SignedInShell>{children}</SignedInShell>
    </Suspense>
  );
}
