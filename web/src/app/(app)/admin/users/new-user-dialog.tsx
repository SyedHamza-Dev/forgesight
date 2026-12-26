"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { FieldError, FormAlert, errorMessage } from "@/components/form-alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api } from "@/lib/api";
import { ROLE_SUMMARY } from "@/lib/roles";
import { ROLES, type ManagedUser } from "@/lib/types";

// Same limits as the API (identity/admin_api.py, identity/passwords.py).
const schema = z.object({
  display_name: z.string().trim().min(1, "Enter a name.").max(100, "Names are at most 100 characters."),
  email: z.email("Enter a valid email address.").max(254),
  role: z.enum(ROLES),
  password: z
    .string()
    .min(12, "Use at least 12 characters.")
    .max(128, "Passwords are at most 128 characters."),
});
type Values = z.infer<typeof schema>;

const EMPTY: Values = { display_name: "", email: "", role: "operator", password: "" };

export function NewUserDialog() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: EMPTY });

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      reset(EMPTY);
      setFailure(null);
    }
  }

  async function onSubmit(values: Values) {
    setFailure(null);
    try {
      const user = await api<ManagedUser>("/admin/users", { method: "POST", body: values });
      toast.success(`${user.display_name} can now sign in`);
    } catch (error) {
      setFailure(errorMessage(error));
      return;
    }
    onOpenChange(false);
    router.refresh();
  }

  const field = (name: keyof Values) => ({
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `new-${name}-error` : undefined,
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button>
          <Plus aria-hidden /> Add user
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add user</DialogTitle>
          <DialogDescription>They sign in with this email and password.</DialogDescription>
        </DialogHeader>
        <form id="new-user" onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          {failure ? <FormAlert>{failure}</FormAlert> : null}
          <div className="grid gap-1.5">
            <Label htmlFor="new-display_name">Name</Label>
            <Input id="new-display_name" autoComplete="off" {...field("display_name")} {...register("display_name")} />
            <FieldError id="new-display_name-error" message={errors.display_name?.message} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="new-email">Email</Label>
            <Input id="new-email" type="email" autoComplete="off" {...field("email")} {...register("email")} />
            <FieldError id="new-email-error" message={errors.email?.message} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="new-role">Role</Label>
            <Controller
              control={control}
              name="role"
              render={({ field: { value, onChange } }) => (
                <>
                  <Select value={value} onValueChange={onChange}>
                    <SelectTrigger id="new-role" className="w-full capitalize">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ROLES.map((role) => (
                        <SelectItem key={role} value={role} className="capitalize">
                          {role}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">{ROLE_SUMMARY[value]}</p>
                </>
              )}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="new-password">Password</Label>
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              {...field("password")}
              {...register("password")}
            />
            {errors.password ? (
              <FieldError id="new-password-error" message={errors.password.message} />
            ) : (
              <p className="text-xs text-muted-foreground">
                12 to 128 characters. Give it to the person yourself, not by email.
              </p>
            )}
          </div>
        </form>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form="new-user" disabled={isSubmitting}>
            {isSubmitting ? <Loader2 className="animate-spin" aria-hidden /> : null}
            {isSubmitting ? "Adding" : "Add user"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
