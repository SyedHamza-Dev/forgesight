import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function PageContainer({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("mx-auto w-full max-w-6xl px-4 pt-6 pb-16 sm:px-6 md:pr-8 md:pl-6 lg:pt-9", className)}>
      {children}
    </div>
  );
}
