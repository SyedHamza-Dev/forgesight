import type { LucideIcon } from "lucide-react";
import { CircleAlert, Inbox, Lock } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type StateProps = {
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
};

function StateFrame({
  icon: Icon,
  tone = "neutral",
  title,
  description,
  action,
  footer,
  className,
}: StateProps & { icon: LucideIcon; tone?: "neutral" | "critical"; footer?: ReactNode }) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 px-6 py-12 text-center",
        className,
      )}
    >
      <div
        className={cn(
          "flex size-9 items-center justify-center rounded-md border bg-background shadow-xs",
          tone === "critical" ? "text-critical-text" : "text-muted-foreground",
        )}
      >
        <Icon className="size-4" aria-hidden />
      </div>
      <div className="max-w-sm space-y-1">
        <p className="text-sm font-medium">{title}</p>
        {description ? (
          <p className="text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action ? <div className="pt-1">{action}</div> : null}
      {footer}
    </div>
  );
}

export function EmptyState({ icon = Inbox, ...props }: StateProps & { icon?: LucideIcon }) {
  return <StateFrame icon={icon} {...props} />;
}

/** For failed requests. The request ID lets a person find the matching audit entry. */
export function ErrorState({ requestId, ...props }: StateProps & { requestId?: string }) {
  return (
    <StateFrame
      icon={CircleAlert}
      tone="critical"
      footer={
        requestId ? (
          <p className="text-xs text-muted-foreground">
            Request ID <span className="numeric select-all">{requestId}</span>
          </p>
        ) : null
      }
      {...props}
    />
  );
}

export function ForbiddenState({
  title = "You do not have access to this page",
  description = "Your role does not include this permission. Ask an administrator if you need it.",
  ...props
}: Partial<StateProps>) {
  return <StateFrame icon={Lock} title={title} description={description} {...props} />;
}
