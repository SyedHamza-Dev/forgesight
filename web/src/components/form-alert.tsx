import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";

/** A failed submit, shown above the form fields. */
export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="flex gap-2 rounded-md bg-critical-subtle px-3 py-2 text-sm text-critical-text">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      {children}
    </p>
  );
}

/** A field's validation message, linked to the field with aria-describedby. */
export function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="text-xs text-critical-text">
      {message}
    </p>
  ) : null;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Something went wrong. Try again.";
}
