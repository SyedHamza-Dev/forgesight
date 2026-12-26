"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CircleAlert, Info, Loader2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, api } from "@/lib/api";
import { safeNext } from "@/lib/login-url";
import type { User } from "@/lib/types";

const schema = z.object({
  email: z.email("Enter a valid email address.").max(254),
  password: z.string().min(1, "Enter your password.").max(128, "Passwords are at most 128 characters."),
});
type Values = z.infer<typeof schema>;

function messageFor(error: unknown): string {
  if (!(error instanceof ApiError)) return "Something went wrong. Try again.";
  if (error.status === 401) return "Wrong email or password.";
  if (error.status === 429) return "Too many failed attempts for this email. Wait 15 minutes, then try again.";
  return error.message;
}

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const expired = params.get("expired") === "1";
  const [failure, setFailure] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema) });

  async function onSubmit(values: Values) {
    setFailure(null);
    try {
      await api<User>("/auth/login", { method: "POST", body: values });
    } catch (error) {
      setFailure(messageFor(error));
      return;
    }
    router.replace(next);
    router.refresh();
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      {failure ? (
        <p role="alert" className="flex gap-2 rounded-md bg-critical-subtle px-3 py-2 text-sm text-critical-text">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {failure}
        </p>
      ) : expired ? (
        <p role="status" className="flex gap-2 rounded-md bg-info-subtle px-3 py-2 text-sm text-info-text">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          Your session ended. Sign in again to continue.
        </p>
      ) : null}

      <div className="grid gap-1.5">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          type="email"
          autoComplete="username"
          autoFocus
          className="h-9"
          aria-invalid={errors.email ? true : undefined}
          aria-describedby={errors.email ? "email-error" : undefined}
          {...register("email")}
        />
        {errors.email ? (
          <p id="email-error" className="text-xs text-critical-text">{errors.email.message}</p>
        ) : null}
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          className="h-9"
          aria-invalid={errors.password ? true : undefined}
          aria-describedby={errors.password ? "password-error" : undefined}
          {...register("password")}
        />
        {errors.password ? (
          <p id="password-error" className="text-xs text-critical-text">{errors.password.message}</p>
        ) : null}
      </div>

      <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
        {isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : null}
        {isSubmitting ? "Signing in" : "Sign in"}
      </Button>
    </form>
  );
}
