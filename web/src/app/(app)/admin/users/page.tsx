import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader, Section } from "@/components/page-header";
import { RoleMark } from "@/components/role-mark";
import { PageContainer } from "@/components/shell/page-container";
import { ForbiddenState } from "@/components/states";
import { Skeleton } from "@/components/ui/skeleton";
import { ROLE_SUMMARY } from "@/lib/roles";
import { Forbidden, getCurrentUser, serverApi } from "@/lib/server/session";
import { type Machine, type ManagedUser, ROLES } from "@/lib/types";

import { NewUserDialog } from "./new-user-dialog";
import { UsersList } from "./users-list";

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
  return <UsersList users={users} machines={machines} currentUserId={currentUserId} />;
}

function ListSkeleton() {
  return (
    <div className="panel divide-y" aria-busy="true" aria-label="Loading users">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-3.5">
          <Skeleton className="size-9 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-52" />
          </div>
        </div>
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
    <PageContainer className="space-y-10">
      <div className="space-y-6">
        <PageHeader title="Users" description="Who can sign in, and what they can see." actions={<NewUserDialog />} />
        <Suspense fallback={<ListSkeleton />}>
          <UserList currentUserId={user.id} />
        </Suspense>
      </div>
      <Section title="What each role can do">
        <ul className="grid gap-4 md:grid-cols-3">
          {ROLES.map((role) => (
            <li key={role} className="panel space-y-1.5 p-5">
              <RoleMark role={role} className="font-medium" />
              <p className="text-meta text-pretty text-muted-foreground">{ROLE_SUMMARY[role]}</p>
            </li>
          ))}
        </ul>
      </Section>
    </PageContainer>
  );
}
