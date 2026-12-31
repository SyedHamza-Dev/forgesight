"use client";

import {
  BookOpen,
  ChevronsUpDown,
  Fan,
  LayoutDashboard,
  LogOut,
  type LucideIcon,
  Menu,
  ScrollText,
  Siren,
  Users,
  Wrench,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";

import { Wordmark } from "@/components/brand-mark";
import { ReplayNotice } from "@/components/replay-notice";
import { Initial } from "@/components/role-mark";
import { NavItem, NavSection } from "@/components/shell/nav";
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
import type { Role, User } from "@/lib/types";

type Item = { href: string; label: string; icon: LucideIcon };
type Section = { label?: string; roles: Role[]; items: Item[] };

// Showing a link is a convenience. Every page and API call checks permission on the server.
const SECTIONS: Section[] = [
  {
    roles: ["operator", "engineer", "admin"],
    items: [
      { href: "/", label: "Overview", icon: LayoutDashboard },
      { href: "/machines", label: "Machines", icon: Fan },
      { href: "/alerts", label: "Alerts", icon: Siren },
      { href: "/tickets", label: "Tickets", icon: Wrench },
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
  if (href === "/") return pathname === "/";
  // An investigation is opened from its alert and has no list of its own.
  if (href === "/alerts" && pathname.startsWith("/investigations/")) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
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
          className="flex w-full items-center gap-3 rounded-lg p-2 text-left transition-colors outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/40"
        >
          <Initial name={user.display_name} className="size-8 bg-primary text-xs text-primary-foreground" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{user.display_name}</span>
            <span className="block truncate text-xs text-muted-foreground capitalize">
              {user.read_only ? "Looking around" : user.role}
            </span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-(--radix-dropdown-menu-trigger-width) min-w-56">
        <DropdownMenuLabel className="truncate font-normal text-muted-foreground">
          {user.read_only ? "Read-only demonstration" : user.email}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut} disabled={signingOut}>
          <LogOut aria-hidden /> {signingOut ? "Leaving" : user.read_only ? "Leave" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SidebarContent({ user }: { user: User }) {
  const pathname = usePathname();
  return (
    <div className="flex h-full flex-col gap-7 overflow-y-auto px-3 pt-5 pb-3">
      <Wordmark className="px-3" />
      <nav aria-label="Main" className="flex-1 space-y-6">
        {SECTIONS.filter((s) => s.roles.includes(user.role)).map((section, i) => (
          <NavSection key={i} label={section.label}>
            {section.items.map((item) => (
              <NavItem key={item.href} {...item} active={isActive(pathname, item.href)} />
            ))}
          </NavSection>
        ))}
      </nav>
      <div className="space-y-3">
        <ReplayNotice className="px-3" />
        <UserMenu user={user} />
      </div>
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
      <a
        href="#content"
        className="fixed top-3 left-3 z-50 -translate-y-20 rounded-md bg-primary px-4 py-2 text-primary-foreground shadow-md transition-transform outline-none focus:translate-y-0"
      >
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 md:block">
        <SidebarContent user={user} />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/90 pr-4 pl-2 backdrop-blur-md md:hidden">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Open menu">
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-68 bg-background p-0">
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <SidebarContent user={user} />
            </SheetContent>
          </Sheet>
          <Wordmark />
          <ReplayNotice short className="ml-auto max-w-36 text-right text-[11px] leading-tight [&_svg]:hidden" />
        </div>
        <main id="content" tabIndex={-1} className="flex-1 outline-none">
          {children}
        </main>
      </div>
    </div>
  );
}
