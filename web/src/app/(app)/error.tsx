"use client";

import { PageContainer } from "@/components/shell/page-container";
import { ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";

export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  return (
    <PageContainer>
      <ErrorState
        title="This page could not be loaded"
        description="The ForgeSight API may not be running, or it returned an error. Check that it is up, then try again."
        requestId={digest}
        action={
          <Button variant="outline" size="sm" onClick={() => retry()}>
            Try again
          </Button>
        }
      />
    </PageContainer>
  );
}
