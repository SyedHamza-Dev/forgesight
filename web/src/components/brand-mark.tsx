import { cn } from "@/lib/utils";

/**
 * A sight glass: the round window on a compressor through which an engineer sees inside.
 * Also in app/icon.svg.
 */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("size-6 shrink-0", className)}>
      <circle cx="12" cy="12" r="12" fill="oklch(0.29 0.04 228)" />
      <circle cx="12" cy="12" r="8.25" fill="oklch(0.2 0.03 232)" />
      {/* The level behind the glass */}
      <path d="M4.1 13.9c2.4-1.5 4.9-1.5 7.9 0s5.5 1.5 7.9 0A8.25 8.25 0 0 1 4.1 13.9Z" fill="oklch(0.83 0.115 205)" />
      <circle cx="12" cy="12" r="8.25" fill="none" stroke="oklch(0.96 0.01 215)" strokeWidth="1.5" />
      <path d="M7.6 9.6a5 5 0 0 1 2.9-2.7" fill="none" stroke="oklch(0.96 0.01 215)" strokeWidth="1.25" strokeLinecap="round" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("display flex items-center gap-2.5 text-base font-semibold", className)}>
      <BrandMark />
      ForgeSight
    </span>
  );
}
