import { cn } from "@/lib/utils";

/** A gauge needle inside a square: reading an instrument, not running a machine. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      aria-hidden
      className={cn("size-5 shrink-0", className)}
    >
      <rect width="20" height="20" rx="4" className="fill-primary" />
      <path
        d="M4.5 13.5a5.5 5.5 0 0 1 11 0"
        className="fill-none stroke-primary-foreground/45"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <path
        d="M10 13.5l3.2-4.1"
        className="fill-none stroke-brand"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
      <circle cx="10" cy="13.5" r="1.25" className="fill-primary-foreground" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-2 font-semibold tracking-tight", className)}>
      <BrandMark />
      ForgeSight
    </span>
  );
}
