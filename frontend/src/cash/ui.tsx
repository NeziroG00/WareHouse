import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatTime } from "@/cash/dates";
import { formatMoney } from "@/cash/money";
import { useCashSettings } from "@/cash/settings";
import type { DiffStatus } from "@/cash/api";

/* عناصر واجهة خاصة بالصندوق. العناصر المشتركة (PageHeader, PrintButton, Th, Empty, FilterSelect, DateText)
   تبقى في @/components/common. */

export function TimeText({ iso }: { iso: string }) {
  const { settings } = useCashSettings();
  return (
    <span dir="ltr" className="tabular whitespace-nowrap">
      {formatTime(iso, settings.timeFormat)}
    </span>
  );
}

/* ---------- المال ---------- */

/** يعيد دالة تنسيق نصية «1,250.500 د.ل» (للطباعة والنصوص). */
export function useMoneyText(): (minor: number) => string {
  const { settings } = useCashSettings();
  return (minor: number) => `${formatMoney(minor, settings.minorDigits)} ${settings.currencyLabel}`;
}

export function Money({ minor, className, bare }: { minor: number; className?: string; bare?: boolean }) {
  const { settings } = useCashSettings();
  return (
    <span className={cn("tabular whitespace-nowrap", className)}>
      <span dir="ltr">{formatMoney(minor, settings.minorDigits)}</span>
      {!bare && <span className="ms-1 text-[0.8em] opacity-70">{settings.currencyLabel}</span>}
    </span>
  );
}

/* حالة الفرق: عجز / زيادة / مطابق */
export function DiffBadge({ status, minor }: { status: DiffStatus; minor: number }) {
  if (status === "shortage")
    return (
      <Badge variant="destructive">
        عجز <Money minor={Math.abs(minor)} bare />
      </Badge>
    );
  if (status === "surplus")
    return (
      <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800">
        زيادة <Money minor={Math.abs(minor)} bare />
      </Badge>
    );
  return (
    <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">
      مطابق
    </Badge>
  );
}

/** نص الفرق للطباعة: «عجز 5.000 د.ل» */
export function diffText(status: DiffStatus, minor: number, fmt: (m: number) => string): string {
  if (status === "shortage") return `عجز ${fmt(Math.abs(minor))}`;
  if (status === "surplus") return `زيادة ${fmt(Math.abs(minor))}`;
  return "مطابق";
}

export function CorrectedBadge({ label = "مصحَّح", onClick }: { label?: string; onClick?: () => void }) {
  const cls = "border-orange-300 bg-orange-50 text-orange-800";
  if (!onClick)
    return (
      <Badge variant="outline" className={cls}>
        {label}
      </Badge>
    );
  return (
    <button type="button" onClick={onClick} title="عرض سجل التصحيح">
      <Badge variant="outline" className={cn(cls, "cursor-pointer hover:bg-orange-100")}>
        {label}
      </Badge>
    </button>
  );
}

export function StatCard({ label, children, tone }: { label: string; children: ReactNode; tone?: "bad" | "good" | "warn" }) {
  return (
    <Card className="gap-1 p-4">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div
        className={cn(
          "text-xl font-bold",
          tone === "bad" && "text-red-600",
          tone === "good" && "text-emerald-600",
          tone === "warn" && "text-amber-600",
        )}
      >
        {children}
      </div>
    </Card>
  );
}
