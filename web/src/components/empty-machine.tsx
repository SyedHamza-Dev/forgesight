import { Database, Fan, type LucideIcon } from "lucide-react";

import { EmptyState } from "@/components/states";

/** The two reasons there is no machine to show, said the same way on every page. */

export function NoMachines() {
  return (
    <div className="panel">
      <EmptyState
        icon={Fan}
        title="No machines assigned to you"
        description="Ask an administrator to assign the machines you work on."
      />
    </div>
  );
}

export function NoReadings({ icon = Database }: { icon?: LucideIcon }) {
  return (
    <div className="panel">
      <EmptyState
        icon={icon}
        title="No readings yet"
        description={
          <>
            Readings appear here once the dataset is replayed. With the API and the worker running, start{" "}
            <code className="code whitespace-nowrap">python -m app.replayer</code> (see the README).
          </>
        }
      />
    </div>
  );
}
