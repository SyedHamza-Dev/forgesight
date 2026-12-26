import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { ForbiddenState } from "@/components/states";
import { Skeleton } from "@/components/ui/skeleton";
import { Forbidden, getCurrentUser, serverApi } from "@/lib/server/session";
import type { Machine, ManagedUser } from "@/lib/types";

import { NewUserDialog } from "./new-user-dialog";
import { UsersTable } from "./users-table";

export const metadata: Metadata = { title: "Users" };

async function UserList({ currentUserId }: { currentUserId: number }) {
  let users: ManagedUser[];
  let machines: Machine[];
  try {
    [users, machines] = await Promise.all([
      serverApi<ManagedUser[]>("/admin/users"),
      serverApi<Machine[]>("/admin/machines"),
    ]);
  } catch (error) {
    // The role can change between the check above and this request.
    if (error instanceof Forbidden) return <ForbiddenState />;
    throw error;
  }
  return <UsersTable users={users} machines={machines} currentUserId={currentUserId} />;
}

function TableSkeleton() {
  return (
    <div className="space-y-2" aria-busy="true" aria-label="Loading users">
      <Skeleton className="h-9 w-full" />
      {[0, 1, 2].map((i) => (
        <Skeleton key={i} className="h-12 w-full" />
      ))}
    </div>
  );
}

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
      <PageHeader
        title="Users"
        description="People who can sign in, their roles and machine assignments."
        actions={<NewUserDialog />}
      />
      <Suspense fallback={<TableSkeleton />}>
        <UserList currentUserId={user.id} />
      </Suspense>
    </PageContainer>
  );
}
