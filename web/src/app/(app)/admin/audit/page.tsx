import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState, ForbiddenState } from "@/components/states";
import { getCurrentUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Audit log" };

export default async function Page() {
  const user = await getCurrentUser();
  if (user.role !== "admin") {
    return (
      <PageContainer>
        <ForbiddenState />
      </PageContainer>
    );
  }
  return (
    <PageContainer className="space-y-6">
      <PageHeader title="Audit log" description="Sign-ins, refusals and administrative actions, newest first." />
      {/* Temporary until the next step adds the table. */}
      <EmptyState title="Table arrives in the next step" description="The API for this page is ready; its screen is built next." />
    </PageContainer>
  );
}
