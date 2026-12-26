import { CircleDashed, Clock, Radio } from "lucide-react";

import { Badge } from "@/components/ui/badge";

/** Whether readings are arriving. Based on when data reached ForgeSight, not dataset time. */
export function FeedStatus({ lastReceivedAt, stale }: { lastReceivedAt: string | null; stale: boolean }) {
  if (lastReceivedAt === null) {
    return (
      <Badge variant="neutral">
        <CircleDashed aria-hidden />
        No data
      </Badge>
    );
  }
  if (stale) {
    return (
      <Badge variant="warning">
        <Clock aria-hidden />
        Stale
      </Badge>
    );
  }
  return (
    <Badge variant="ok">
      <Radio aria-hidden />
      Receiving
    </Badge>
  );
}
