import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export function Panel({ className, children }: { className?: string; children: ReactNode }) {
  return <Card className={cn("gap-0 overflow-hidden p-0", className)}>{children}</Card>;
}

export function PanelHeader({
  title,
  description,
  trailing,
  icon,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  trailing?: ReactNode;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3 border-b bg-muted/40 px-4 py-3", className)}>
      <div className="min-w-0">
        <div className="flex items-center gap-2 font-semibold">
          {icon}
          {title}
        </div>
        {description && <div className="mt-0.5 text-xs text-muted-foreground">{description}</div>}
      </div>
      {trailing && <div className="text-sm">{trailing}</div>}
    </div>
  );
}

export function PanelBody({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={className}>{children}</div>;
}

export function PanelFooter({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("border-t bg-muted/20 px-4 py-3", className)}>{children}</div>;
}

export function PanelStat({
  label,
  children,
  tone,
  className,
}: {
  label: ReactNode;
  children: ReactNode;
  tone?: "bad" | "good" | "warn";
  className?: string;
}) {
  return (
    <div className={cn("min-w-24", className)}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div
        className={cn(
          "mt-0.5 font-semibold",
          tone === "bad" && "text-red-600",
          tone === "good" && "text-emerald-600",
          tone === "warn" && "text-amber-600",
        )}
      >
        {children}
      </div>
    </div>
  );
}
