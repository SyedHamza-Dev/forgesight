"use client";

import { BookOpen, ChevronsUpDown, ClipboardList, Gauge, LogOut, Menu, ScrollText, Siren, Users } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

import { Wordmark } from "@/components/brand-mark";
import { NavItem, NavSection } from "@/components/shell/nav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { ApiError, api } from "@/lib/api";
import { ROLE_TONE } from "@/lib/roles";
import type { Role, User } from "@/lib/types";

type Item = { href: string; label: string; icon: typeof Gauge };
type Section = { label: string; roles: Role[]; items: Item[] };

// Showing a link is a convenience. Every page and API call checks permission on the server.
const SECTIONS: Section[] = [
  {
    label: "Workspace",
    roles: ["operator", "engineer", "admin"],
    items: [
      { href: "/machines", label: "Machines", icon: Gauge },
      { href: "/alerts", label: "Alerts", icon: Siren },
      { href: "/tickets", label: "Tickets", icon: ClipboardList },
      { href: "/knowledge", label: "Knowledge", icon: BookOpen },
    ],
  },
  {
    label: "Admin",
    roles: ["admin"],
    items: [
      { href: "/admin/users", label: "Users", icon: Users },
      { href: "/admin/audit", label: "Audit log", icon: ScrollText },
    ],
  },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

function UserMenu({ user }: { user: User }) {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    try {
      await api("/auth/logout", { method: "POST" });
    } catch (error) {
      // An already-ended session is fine; anything else is worth saying.
      if (!(error instanceof ApiError && error.status === 401)) {
        toast.error("Could not sign out", { description: error instanceof Error ? error.message : undefined });
        setSigningOut(false);
        return;
      }
    }
    router.replace("/login");
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="flex w-full items-center gap-2.5 rounded-md p-2 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/40"
        >
          <span className="flex size-7 shrink-0 items-center justify-center rounded-sm bg-primary text-xs font-medium text-primary-foreground">
            {user.display_name.slice(0, 1).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{user.display_name}</span>
            <span className="block truncate text-xs text-muted-foreground capitalize">{user.role}</span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-(--radix-dropdown-menu-trigger-width) min-w-56">
        <DropdownMenuLabel className="space-y-1 font-normal">
          <p className="truncate text-sm font-medium">{user.display_name}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          <Badge variant={ROLE_TONE[user.role]} className="capitalize">
            {user.role}
          </Badge>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut} disabled={signingOut}>
          <LogOut aria-hidden /> {signingOut ? "Signing out" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SidebarContent({ user }: { user: User }) {
  const pathname = usePathname();
  return (
    <div className="flex h-full flex-col gap-6 p-3">
      <Wordmark className="px-2 pt-1 text-sm" />
      <nav aria-label="Main" className="flex-1 space-y-5">
        {SECTIONS.filter((s) => s.roles.includes(user.role)).map((section) => (
          <NavSection key={section.label} label={section.label}>
            {section.items.map((item) => (
              <NavItem key={item.href} {...item} active={isActive(pathname, item.href)} />
            ))}
          </NavSection>
        ))}
      </nav>
      <UserMenu user={user} />
    </div>
  );
}

export function AppShell({ user, children }: { user: User; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const [lastPath, setLastPath] = useState(pathname);
  // Close the mobile menu after navigating.
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  return (
    <div className="flex flex-1">
      <aside className="sticky top-8 hidden h-[calc(100dvh-2rem)] w-58 shrink-0 border-r bg-subtle md:block">
        <SidebarContent user={user} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-8 z-30 flex h-12 items-center gap-2 border-b bg-background/95 px-3 md:hidden">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Open menu">
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-64 bg-subtle p-0">
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <SidebarContent user={user} />
            </SheetContent>
          </Sheet>
          <Wordmark className="text-sm" />
        </div>
        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
