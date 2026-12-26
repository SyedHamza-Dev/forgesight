import { Boxes } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { ROLE_TONE } from "@/lib/roles";
import { getCurrentUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Home" };

export default async function HomePage() {
  const user = await getCurrentUser();
  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title={`Welcome, ${user.display_name}`}
        description={
          <span className="flex items-center gap-2">
            Signed in as {user.email}
            <Badge variant={ROLE_TONE[user.role]} className="capitalize">
              {user.role}
            </Badge>
          </span>
        }
      />
      <div className="rounded-md border border-dashed border-border-strong">
        <EmptyState
          icon={Boxes}
          title="No machine data yet"
          description="Machine screens arrive with the replayed MetroPT-3 data in milestone 2."
        />
      </div>
    </PageContainer>
  );
}
