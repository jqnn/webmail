"use client";

import { X } from "lucide-react";

import { Button } from "~/components/ui/button";
import { useI18n } from "~/i18n";
import { cn } from "~/lib/utils";

export const Hint = ({ className, ...props }: React.ComponentProps<"p">) => (
  <p className={cn("text-muted-foreground text-sm", className)} {...props} />
);

export const Failed = ({ children }: { children: React.ReactNode }) => (
  <p
    role="alert"
    className="text-destructive bg-destructive/10 rounded-lg px-3 py-2 text-sm wrap-anywhere whitespace-pre-line"
  >
    {children}
  </p>
);

/** Something that should be known, and what can be done about it. */
export const Notice = ({
  children,
  action,
  onAction,
  busy,
}: {
  children: React.ReactNode;
  action: string;
  onAction: () => void;
  busy: boolean;
}) => (
  <div className="bg-highlight flex flex-wrap items-center gap-x-4 gap-y-1 rounded-[10px] px-3.5 py-2.5 text-sm">
    <p className="min-w-56 flex-1 wrap-anywhere">{children}</p>
    <Button
      type="button"
      variant="link"
      className="h-8 px-0 text-sm font-semibold"
      disabled={busy}
      onClick={onAction}
    >
      {action}
    </Button>
  </div>
);

export function Remove({
  name,
  onClick,
}: {
  name: string;
  onClick: () => void;
}) {
  const { t } = useI18n();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={t("common.remove", { name })}
      onClick={onClick}
    >
      <X />
    </Button>
  );
}

export const Check = ({
  children,
  ...props
}: Omit<React.ComponentProps<"input">, "type">) => (
  <label className="flex min-h-9 w-fit cursor-pointer items-center gap-2.5">
    <input
      type="checkbox"
      className="accent-primary size-4.5 shrink-0 cursor-pointer"
      {...props}
    />
    {children}
  </label>
);
