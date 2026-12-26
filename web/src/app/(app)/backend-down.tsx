"use client";

import { ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";

export function BackendDown({ status }: { status: number | null }) {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <ErrorState
        title="The ForgeSight API is not responding"
        description={
          status
            ? `It answered with an error (${status}). Try again in a moment.`
            : "It could not be reached. Check that the backend is running, then try again."
        }
        action={
          <Button variant="outline" size="sm" onClick={() => window.location.reload()}>
            Try again
          </Button>
        }
      />
    </div>
  );
}
