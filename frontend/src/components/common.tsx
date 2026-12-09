import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Inbox, Minus, Printer, type LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TableHead } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { errMsg, type AlertLevel, type Item, type MoveType, type Unit } from "@/lib/api";
import { PrintPreview } from "@/components/report/PrintPreview";
import type { SheetData } from "@/components/report/ReportSheet";
import { formatDateTime } from "@/lib/dates";
import { useSettings } from "@/lib/settings";
import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "@/components/ui/card";

/* ---------- رأس الصفحة ---------- */
export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-5 flex items-center justify-between gap-3">
      <h1 className="text-2xl font-bold">{title}</h1>
      <div className="flex items-center gap-2">{children}</div>
    </div>
  );
}

/* زر الطباعة: يبني بيانات التقرير ثم يفتح معاينة بقالب الطباعة (طباعة / PDF / صورة PNG) */
export function PrintButton({
  build,
  label = "طباعة / PDF",
  size,
}: {
  build: () => SheetData | Promise<SheetData>;
  label?: string;
  size?: "default" | "sm";
}) {
  const [data, setData] = useState<SheetData | null>(null);
  const [busy, setBusy] = useState(false);
  const open = async () => {
    setBusy(true);
    try {
      setData(await build());
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button variant="outline" size={size} onClick={open} disabled={busy}>
        <Printer className="size-4" />
        {busy ? "جارٍ التجهيز…" : label}
      </Button>
      {data && <PrintPreview data={data} onClose={() => setData(null)} />}
    </>
  );
}

/* رأس عمود محاذٍ لبداية السطر (يمين في RTL) */
export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return <TableHead className={cn("text-start", className)}>{children}</TableHead>;
}

export function Empty({
  children,
  icon: Icon = Inbox,
  action,
}: {
  children: ReactNode;
  icon?: LucideIcon;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="flex flex-col items-center gap-3 py-12 text-center">
      <div className="grid size-12 place-items-center rounded-full bg-[var(--module-accent-soft)] text-[var(--module-accent)]">
        <Icon className="size-6" />
      </div>
      <p className="max-w-sm text-sm text-muted-foreground">{children}</p>
      {action && (
        <Button size="sm" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
    </div>
  );
}

/* ---------- التاريخ ---------- */
export function DateText({ iso }: { iso: string }) {
  const { settings } = useSettings();
  return (
    <span dir="ltr" className="tabular whitespace-nowrap">
      {formatDateTime(iso, settings.dateDisplay, settings.timeFormat)}
    </span>
  );
}

/* ---------- حالة المخزون ---------- */
export function AlertBadge({ level }: { level: AlertLevel }) {
  if (level === "low") return <Badge variant="destructive">عجز</Badge>;
  if (level === "near")
    return (
      <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-700">
        قارب على النفاد
      </Badge>
    );
  return (
    <Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-700">
      متوفر
    </Badge>
  );
}

/* ---------- نوع الحركة ---------- */
export const TYPE_LABEL: Record<MoveType, string> = {
  in: "توريد",
  out: "صرف",
  transfer_out: "تحويل صادر",
  transfer_in: "تحويل وارد",
  waste: "تالف",
  adjust: "جرد",
  direct_purchase: "شراء مباشر",
  correction: "تصحيح",
};

const TYPE_STYLE: Record<MoveType, string> = {
  in: "border-emerald-200 bg-emerald-50 text-emerald-700",
  out: "border-sky-200 bg-sky-50 text-sky-700",
  transfer_out: "border-violet-200 bg-violet-50 text-violet-700",
  transfer_in: "border-violet-200 bg-violet-50 text-violet-700",
  waste: "border-red-200 bg-red-50 text-red-700",
  adjust: "border-slate-300 bg-slate-100 text-slate-700",
  direct_purchase: "border-amber-300 bg-amber-50 text-amber-700",
  correction: "border-orange-300 bg-orange-50 text-orange-700",
};

export function TypeBadge({ type }: { type: MoveType }) {
  return (
    <Badge variant="outline" className={TYPE_STYLE[type]}>
      {TYPE_LABEL[type]}
    </Badge>
  );
}

/* سهم أخضر للزيادة وأحمر للنقصان */
export function DeltaCell({ delta, text }: { delta: number; text: string }) {
  if (delta === 0) return <Minus className="size-4 text-muted-foreground" />;
  const up = delta > 0;
  return (
    <span className={cn("inline-flex items-center gap-1 font-medium", up ? "text-emerald-600" : "text-red-600")}>
      {up ? <ArrowUp className="size-4" /> : <ArrowDown className="size-4" />}
      {text}
    </span>
  );
}

/* ---------- قائمة منسدلة للفلاتر (قيمة نصية، بدون قيمة فارغة) ---------- */
export function FilterSelect({
  value,
  onChange,
  options,
  className,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  className?: string;
  placeholder?: string;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={cn("w-44", className)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/* ---------- الكمية + الوحدة ---------- */
export function defaultUnitId(units: Unit[], pref: "large" | "base"): number {
  const s = [...units].sort((a, b) => b.factor - a.factor);
  return (pref === "large" ? s[0] : s[s.length - 1])?.id ?? 0;
}

export function QtyField({
  units,
  baseUnit,
  qty,
  unitId,
  onQty,
  onUnit,
  placeholder,
  disabled,
}: {
  units: Unit[];
  baseUnit: string;
  qty: string;
  unitId: number;
  onQty: (v: string) => void;
  onUnit: (id: number) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const sorted = useMemo(() => [...units].sort((a, b) => b.factor - a.factor), [units]);
  return (
    <div className="flex gap-2">
      <Input
        dir="ltr"
        inputMode="decimal"
        className="tabular w-32 text-start"
        value={qty}
        placeholder={placeholder ?? "0"}
        disabled={disabled}
        onChange={(e) => onQty(e.target.value)}
      />
      <Select value={unitId ? String(unitId) : ""} onValueChange={(v) => onUnit(Number(v))} disabled={disabled}>
        <SelectTrigger className="w-44">
          <SelectValue placeholder="الوحدة" />
        </SelectTrigger>
        <SelectContent>
          {sorted.map((u) => (
            <SelectItem key={u.id} value={String(u.id)}>
              {u.factor > 1 ? `${u.name} (${u.factor} ${baseUnit})` : u.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/* ---------- اختيار صنف بالبحث الكتابي ---------- */
export function ItemPicker({
  items,
  value,
  onChange,
  disabled,
}: {
  items: Item[];
  value: number;
  onChange: (id: number) => void;
  disabled?: boolean;
}) {
  const selected = items.find((i) => i.id === value);
  const [text, setText] = useState("");
  const [focus, setFocus] = useState(false);

  const label = (i: Item) => `${i.name} — ${i.warehouseName}`;
  const matches = useMemo(() => {
    const s = text.trim();
    const list = s ? items.filter((i) => i.name.includes(s) || i.warehouseName.includes(s)) : items;
    return list.slice(0, 8);
  }, [items, text]);

  return (
    <div className="relative">
      <Input
        value={selected && !focus ? label(selected) : text}
        placeholder="اكتب اسم الصنف للبحث…"
        disabled={disabled}
        onFocus={() => {
          setFocus(true);
          setText("");
        }}
        onBlur={() => setFocus(false)}
        onChange={(e) => {
          setText(e.target.value);
          if (value) onChange(0);
        }}
      />
      {focus && !disabled && (
        <div className="absolute inset-x-0 top-full z-50 mt-1 max-h-64 overflow-auto rounded-md border bg-popover p-1 shadow-md">
          {matches.length === 0 ? (
            <div className="px-3 py-2 text-sm text-muted-foreground">لا توجد أصناف مطابقة</div>
          ) : (
            matches.map((i) => (
              <button
                key={i.id}
                type="button"
                className="flex w-full items-center justify-between gap-3 rounded-sm px-3 py-2 text-start text-sm hover:bg-accent"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(i.id);
                  setFocus(false);
                }}
              >
                <span>{i.name}</span>
                <span className="text-xs text-muted-foreground">{i.warehouseName}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- هيكل التحميل ---------- */
export function PageSkeleton({ variant }: { variant: "cards-table" | "table" | "cards" }) {
  return (
    <div role="status" aria-busy="true" aria-label="جارٍ التحميل">
      <span className="sr-only">جارٍ التحميل…</span>
      {(variant === "cards" || variant === "cards-table") && (
        <div className="mb-5 grid grid-cols-3 gap-4">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </div>
      )}
      {(variant === "cards-table" || variant === "table") && (
        <Card className="space-y-3 p-6">
          {Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-8" />)}
        </Card>
      )}
    </div>
  );
}
