"use client";

import { ChevronDown, LogOut, MoreHorizontal, UserRound } from "lucide-react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export function RoleSelect({ id }: { id: string }) {
  return (
    <Select defaultValue="operator">
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="operator">Operator</SelectItem>
        <SelectItem value="engineer">Engineer</SelectItem>
        <SelectItem value="admin">Admin</SelectItem>
      </SelectContent>
    </Select>
  );
}

export function MachineCheckbox() {
  return (
    <div className="flex items-center gap-2">
      <Checkbox id="design-machine" defaultChecked />
      <Label htmlFor="design-machine" className="font-normal">
        <span className="numeric">compressor-001</span>
      </Label>
    </div>
  );
}

export function OverlayDemos() {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Dialog>
        <DialogTrigger asChild>
          <Button variant="outline">Dialog</Button>
        </DialogTrigger>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New user</DialogTitle>
            <DialogDescription>
              The person signs in with this email and the password you set.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-1">
            <div className="grid gap-1.5">
              <Label htmlFor="dialog-email">Email</Label>
              <Input id="dialog-email" type="email" placeholder="name@example.com" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="dialog-role">Role</Label>
              <RoleSelect id="dialog-role" />
            </div>
          </div>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button>Create user</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button variant="destructive-subtle">Confirm dialog</Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disable this user?</AlertDialogTitle>
            <AlertDialogDescription>
              They are signed out at once and cannot sign in until an administrator enables them
              again.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive">Disable user</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost">
            <span className="flex size-5 items-center justify-center rounded-sm bg-accent text-xs font-medium">
              A
            </span>
            Admin
            <ChevronDown className="text-muted-foreground" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuLabel className="font-normal">
            <p className="text-sm font-medium">Admin</p>
            <p className="text-xs text-muted-foreground">admin@example.com</p>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem>
            <UserRound /> Account
          </DropdownMenuItem>
          <DropdownMenuItem>
            <LogOut /> Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Row actions">
            <MoreHorizontal />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Row actions</TooltipContent>
      </Tooltip>

      <Button variant="outline" onClick={() => toast.success("User created")}>
        Success toast
      </Button>
      <Button
        variant="outline"
        onClick={() =>
          toast.error("Could not save changes", {
            description: "The server did not respond. Try again.",
          })
        }
      >
        Error toast
      </Button>
    </div>
  );
}
