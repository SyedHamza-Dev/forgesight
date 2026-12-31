import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="group -ml-1 inline-flex items-center gap-1.5 rounded-md px-1 text-meta text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40"
    >
      <ArrowLeft className="size-3.5 transition-transform duration-150 group-hover:-translate-x-0.5" aria-hidden />
      {children}
    </Link>
  );
}

export function PageHeader({
  title,
  description,
  back,
  actions,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Where the person came from. */
  back?: { href: string; label: string };
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("space-y-3", className)}>
      {back ? <BackLink href={back.href}>{back.label}</BackLink> : null}
      {/* The actions move under the title when the title would get less than its 24rem. */}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-[1_1_24rem] space-y-1.5 max-sm:basis-full">
          <h1 className="display text-2xl leading-tight font-semibold sm:text-[1.75rem]">{title}</h1>
          {description ? <div className="max-w-[72ch] text-sm text-pretty text-muted-foreground">{description}</div> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2 sm:pt-1">{actions}</div> : null}
      </div>
    </header>
  );
}

/** A titled part of a page; the title names the region for assistive technology. */
export function Section({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-label={title} className={cn("space-y-4", className)}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="space-y-0.5">
          <h2 className="display text-lg leading-snug font-semibold">{title}</h2>
          {description ? <p className="text-meta text-muted-foreground">{description}</p> : null}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}
