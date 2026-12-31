import type { Metadata } from "next";
import Link from "next/link";

import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFoundPage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-7 p-6 text-center">
      <BrandMark className="size-20 drop-shadow-md" />
      <div className="space-y-1.5">
        <h1 className="display text-2xl font-semibold">Page not found</h1>
        <p className="text-muted-foreground">Nothing in ForgeSight has this address.</p>
      </div>
      <Button asChild>
        <Link href="/">Go to the overview</Link>
      </Button>
    </main>
  );
}
