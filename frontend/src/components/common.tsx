import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { loadAccessFlags } from "@/lib/access";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Download,
  Inbox,
  Minus,
  PackageX,
  Printer,
  ShieldAlert,
  type LucideIcon,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { cn, formatDateTime } from "@/lib/shared";
import { api, errMsg, type AlertLevel, type Item, type Movement, type MoveType, type Unit } from "@/lib/api";
import { useAppActions, useSettings } from "@/lib/context";
import { PrintPreview, type SheetData } from "@/components/ReportPrint";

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

/** زر تصدير إلى Excel (CSV): يفتح نافذة الحفظ ويعرض مسار الملف عند النجاح. */
export function ExportButton({ run, label = "تصدير إلى Excel" }: { run: () => Promise<string>; label?: string }) {
  const [busy, setBusy] = useState(false);

  const click = async () => {
    setBusy(true);
    try {
      const path = await run();
      if (path) toast.success(`تم التصدير إلى: ${path}`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button variant="outline" onClick={click} disabled={busy}>
      <Download className="size-4" />
      {busy ? "جارٍ التصدير…" : label}
    </Button>
  );
}

/* ---------- حوار التأكيد ---------- */
export function ConfirmDialog({
  open,
  onOpenChange,
  title = "تأكيد العملية",
  description,
  confirmLabel = "تأكيد وإكمال العملية",
  cancelLabel = "تراجع",
  destructive = false,
  busy = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className={destructive ? "size-5 text-destructive" : "size-5 text-amber-600"} />
            {title}
          </DialogTitle>
          <DialogDescription className="pt-2 text-start">{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:justify-start">
          <Button
            type="button"
            variant={destructive ? "destructive" : "default"}
            disabled={busy}
            onClick={() => void onConfirm()}
          >
            {busy ? "جارٍ التنفيذ…" : confirmLabel}
          </Button>
          <Button type="button" variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* رأس عمود محاذٍ لبداية السطر (يمين في RTL) */
export function Th({ children, className }: { children?: ReactNode; className?: string }) {
  return <TableHead className={cn("text-start", className)}>{children}</TableHead>;
}

/** عرض اختصار لوحة المفاتيح بشكل موحّد في كل الأزرار. */
export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd dir="ltr" className="ms-auto rounded bg-background/25 px-1.5 py-0.5 text-xs font-normal opacity-90">
      {children}
    </kbd>
  );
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

/* الترجيع من القسم يُسجَّل بنوع in، فيُعرض بشارته الخاصة بدلاً من «توريد» */
export function typeLabelOf(type: MoveType, subType?: string): string {
  return subType === "return" ? "ترجيع" : TYPE_LABEL[type];
}

export function TypeBadge({ type, subType }: { type: MoveType; subType?: string }) {
  const isReturn = subType === "return";
  return (
    <Badge
      variant="outline"
      className={isReturn ? "border-teal-200 bg-teal-50 text-teal-700" : TYPE_STYLE[type]}
    >
      {typeLabelOf(type, subType)}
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

/* ---------- جدول الحركات ---------- */
function moveTarget(m: Movement): string {
  if (m.type === "out") return m.department || "—";
  if (m.type === "transfer_out") return m.counterpartWarehouse ? `إلى: ${m.counterpartWarehouse}` : "—";
  if (m.type === "transfer_in") return m.counterpartWarehouse ? `من: ${m.counterpartWarehouse}` : "—";
  return "—";
}

export function MovementTable({
  rows,
  compact,
  adminActive = false,
  onChanged,
}: {
  rows: Movement[];
  compact?: boolean;
  adminActive?: boolean;
  onChanged?: () => void;
}) {
  const { openMovement } = useAppActions();
  if (rows.length === 0)
    return (
      <Empty icon={ArrowLeftRight} action={!compact ? { label: "تسجيل حركة", onClick: openMovement } : undefined}>
        لا توجد حركات
      </Empty>
    );
  return (
    <Table stickyHeader={!compact}>
      <TableHeader>
        <TableRow>
          <Th>التاريخ والوقت</Th>
          <Th>الصنف</Th>
          <Th>المستودع</Th>
          <Th>النوع</Th>
          <Th>الكمية</Th>
          <Th>القسم / الجهة</Th>
          {!compact && <Th>الرصيد بعد الحركة</Th>}
          {!compact && <Th>ملاحظة</Th>}
          {!compact && adminActive && <Th>إجراء إداري</Th>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((m) => (
          <TableRow key={m.id}>
            <TableCell>
              <DateText iso={m.createdAt} />
            </TableCell>
            <TableCell className="font-medium">{m.itemName}</TableCell>
            <TableCell>{m.warehouseName}</TableCell>
            <TableCell>
              <TypeBadge type={m.type} subType={m.subType} />
            </TableCell>
            <TableCell>
              <DeltaCell delta={m.delta} text={m.deltaText} />
            </TableCell>
            <TableCell>{moveTarget(m)}</TableCell>
            {!compact && <TableCell className="text-muted-foreground">{m.balanceAfterText}</TableCell>}
            {!compact && <TableCell className="max-w-48 truncate text-muted-foreground">{m.note || "—"}</TableCell>}
            {!compact && adminActive && (
              <TableCell className="flex gap-1">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={async () => {
                    try {
                      await api.movements.correct(m.id);
                      toast.success("تم التصحيح");
                      onChanged?.();
                    } catch (e) {
                      toast.error(errMsg(e));
                    }
                  }}
                >
                  تعديل/تصحيح
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  onClick={async () => {
                    try {
                      await api.movements.adminDelete(m.id);
                      toast.success("تم الحذف");
                      onChanged?.();
                    } catch (e) {
                      toast.error(errMsg(e));
                    }
                  }}
                >
                  حذف
                </Button>
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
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
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-8" />
          ))}
        </Card>
      )}
    </div>
  );
}

/* ---------- الوضع الإداري وتنبيه البدء ---------- */
/** يبقى فتح القفل حياً لهذا التشغيل حتى قبل أن تُركَّب واجهة الوضع الإداري. */
let adminUnlockedFlag = false;

/** يُستدعى من صفحة الدخول بعد 15 ضغطة على رقم الإصدار. */
export function markAdminUnlocked() {
  adminUnlockedFlag = true;
  window.dispatchEvent(new Event("admin:unlock"));
}

/** الوضع الإداري: يُفتح بالاختصار Ctrl+Alt+A أو بالضغط 15 مرة على رقم الإصدار، ويطلب الرقم السري. */
export function AdminMode({ onStatus }: { onStatus: (active: boolean) => void }) {
  const [active, setActive] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [pwd, setPwd] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // الاختصار لا يعمل إلا بعد فتح القفل من رقم الإصدار في كل تشغيل للبرنامج
  const [unlocked, setUnlocked] = useState(() => adminUnlockedFlag);
  // يُعلم الصفحات بتغيّر حالة الوضع الإداري لتحدّث صلاحيات التعديل
  useEffect(() => {
    window.dispatchEvent(new Event("admin:state"));
  }, [active]);

  useEffect(() => {
    void api.admin.status().then((v) => {
      setActive(v);
      onStatus(v);
    });
  }, [onStatus]);

  useEffect(() => {
    const onKey = async (e: KeyboardEvent) => {
      if (!(e.ctrlKey && e.altKey && e.code === "KeyA")) return;
      e.preventDefault();
      if (e.repeat || !unlocked) return;
      if (active) {
        await api.admin.exit();
        setActive(false);
        onStatus(false);
        return;
      }
      if (silentRef.current) {
        window.dispatchEvent(new Event("admin:arm"));
        return;
      }
      setPwd("");
      setErr("");
      setAskOpen(true);
    };
    const onOpen = () => {
      if (!active) {
        setPwd("");
        setErr("");
        setAskOpen(true);
      }
    };
    const onUnlock = () => setUnlocked(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("admin:open", onOpen);
    window.addEventListener("admin:unlock", onUnlock);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("admin:open", onOpen);
      window.removeEventListener("admin:unlock", onUnlock);
    };
  }, [active, unlocked, onStatus]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(async () => {
      const v = await api.admin.status();
      if (!v) {
        setActive(false);
        onStatus(false);
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [active, onStatus]);

  // الوضع الصامت: Ctrl+Alt+A يبدأ الالتقاط دون نافذة، ثم يكتب المستخدم الرقم ويضغط Ctrl+Enter.
  // الخطأ لا يظهر شيئاً، والالتقاط يتوقف بعد 20 ثانية أو بالضغط على Esc.
  const silentRef = useRef(false);
  const armedRef = useRef(false);
  const bufRef = useRef("");
  const timerRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    const reload = () => {
      void loadAccessFlags().then((f) => {
        silentRef.current = f.silent;
      });
    };
    reload();
    window.addEventListener("access:changed", reload);
    return () => window.removeEventListener("access:changed", reload);
  }, []);
  useEffect(() => {
    const disarm = () => {
      armedRef.current = false;
      bufRef.current = "";
      window.clearTimeout(timerRef.current);
    };
    const onArm = () => {
      armedRef.current = true;
      bufRef.current = "";
      window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(disarm, 20000);
    };
    const onKey = async (e: KeyboardEvent) => {
      if (!armedRef.current) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
      if (e.key === "Escape") {
        disarm();
        return;
      }
      if (e.ctrlKey && e.key === "Enter") {
        e.preventDefault();
        const digits = bufRef.current;
        disarm();
        if (!digits) return;
        try {
          if (await api.admin.enter(digits)) {
            setActive(true);
            onStatus(true);
          }
        } catch {
          /* صامت عمداً */
        }
        return;
      }
      if (/^\d$/.test(e.key) && bufRef.current.length < 10) {
        bufRef.current += e.key;
        e.preventDefault();
      }
    };
    window.addEventListener("admin:arm", onArm);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("admin:arm", onArm);
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(timerRef.current);
    };
  }, [onStatus]);

  const submit = async () => {
    setBusy(true);
    setErr("");
    try {
      const ok = await api.admin.enter(pwd);
      if (ok) {
        setActive(true);
        onStatus(true);
        setAskOpen(false);
        setPwd("");
      } else {
        setErr("الرقم السري غير صحيح، أو أن المحاولات مؤقتاً موقوفة.");
      }
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {active && <span className="fixed top-2 left-2 z-50 size-3 rounded-full bg-red-600 shadow" title="الوضع الإداري" />}
      <Dialog open={askOpen} onOpenChange={setAskOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>الوضع الإداري</DialogTitle>
            <DialogDescription>أدخل الرقم السري لتفعيل العمليات الإدارية. يبقى مفعّلاً عشر دقائق.</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="space-y-3"
          >
            <Input
              type="password"
              inputMode="numeric"
              autoFocus
              dir="ltr"
              value={pwd}
              onChange={(e) => setPwd(e.target.value.replace(/\D/g, "").slice(0, 10))}
              placeholder="••••••••"
            />
            {err && <p className="text-sm text-red-600">{err}</p>}
            <DialogFooter className="gap-2 sm:justify-start">
              <Button type="submit" disabled={busy || pwd.length === 0}>
                تفعيل
              </Button>
              <Button type="button" variant="outline" onClick={() => setAskOpen(false)}>
                إلغاء
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

const MAX_SHOWN = 6;

function AlertGroup({ title, tone, icon, items }: { title: string; tone: string; icon: ReactNode; items: Item[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <div className={`mb-1.5 flex items-center gap-2 text-sm font-semibold ${tone}`}>
        {icon}
        {title} ({items.length})
      </div>
      <ul className="divide-y rounded-md border text-sm">
        {items.slice(0, MAX_SHOWN).map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-3 px-3 py-2">
            <span>
              {i.name} <span className="text-xs text-muted-foreground">— {i.warehouseName}</span>
            </span>
            <span className={tone}>{i.balanceText}</span>
          </li>
        ))}
        {items.length > MAX_SHOWN && (
          <li className="px-3 py-2 text-xs text-muted-foreground">
            و {items.length - MAX_SHOWN} أصناف أخرى في لوحة التحكم
          </li>
        )}
      </ul>
    </div>
  );
}

/** تنبيه يظهر مرة واحدة عند فتح البرنامج إذا وُجدت أصناف في العجز أو قاربت على النفاد. */
/** يعيد رسالة تنبيه إن لم تُنشأ نسخة احتياطية منذ أسبوع أو أكثر، وإلا null. */
const BACKUP_WARN_DAYS = 7;
export function backupWarning(lastIso: string): string | null {
  if (!lastIso) return "لم تُنشأ أي نسخة احتياطية بعد.";
  const t = Date.parse(lastIso);
  if (Number.isNaN(t)) return null;
  const days = Math.floor((Date.now() - t) / 86_400_000);
  return days >= BACKUP_WARN_DAYS ? `آخر نسخة احتياطية قبل ${days} يوماً.` : null;
}

export function StartupAlert() {
  const [open, setOpen] = useState(false);
  const [low, setLow] = useState<Item[]>([]);
  const [near, setNear] = useState<Item[]>([]);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const checked = useRef(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    Promise.allSettled([api.dashboard.get(), api.backup.status()]).then(([dash, bk]) => {
      let show = false;
      if (dash.status === "fulfilled") {
        setLow(dash.value.low);
        setNear(dash.value.near);
        if (dash.value.low.length + dash.value.near.length > 0) show = true;
      }
      // التنبيه اختياري؛ أي خطأ هنا يُتجاهل بصمت
      if (bk.status === "fulfilled") {
        const msg = backupWarning(bk.value.lastBackupAt);
        setBackupMsg(msg);
        if (msg) show = true;
      }
      if (show) setOpen(true);
    });
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-lg">
        <DialogHeader className="sm:text-start">
          <DialogTitle>تنبيهات عند بدء التشغيل</DialogTitle>
          <DialogDescription>أمور تحتاج إلى انتباهك قبل بدء العمل.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <AlertGroup title="عجز" tone="text-red-600" icon={<PackageX className="size-4" />} items={low} />
          <AlertGroup
            title="قارب على النفاد"
            tone="text-amber-600"
            icon={<AlertTriangle className="size-4" />}
            items={near}
          />
          {backupMsg && (
            <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" />
              <div>
                <div className="font-semibold">النسخ الاحتياطي</div>
                <div>{backupMsg} يُنصح بإنشاء نسخة من الإعدادات.</div>
              </div>
            </div>
          )}
        </div>
        <DialogFooter className="sm:justify-start">
          <Button onClick={() => setOpen(false)}>حسناً</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** إظهار سؤال حفظ الدليل عند أول تشغيل. معطّل حالياً، ويبقى زر الدليل في الإعدادات. */
export const GUIDE_PROMPT_ENABLED = false;

/** يسأل المستخدم مرة واحدة، عند أول تشغيل، إن كان يريد حفظ دليل الاستخدام. */
export function GuidePrompt() {
  const [open, setOpen] = useState(false);
  const checked = useRef(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    api.backup
      .guidePrompted()
      .then((prompted) => {
        if (prompted) return;
        setOpen(true);
        void api.backup.markGuidePrompted().catch(() => undefined);
      })
      .catch(() => undefined);
  }, []);

  const save = async () => {
    try {
      const path = await api.backup.saveGuide();
      if (path) toast.success(`تم حفظ الدليل: ${path}`);
    } catch (e) {
      toast.error(errMsg(e));
    }
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader className="sm:text-start">
          <DialogTitle>أهلاً بك في البرنامج</DialogTitle>
          <DialogDescription>
            هل تريد حفظ دليل الاستخدام على جهازك؟ فيه شرح مبسط لكل شاشة، مع أمثلة من العمل اليومي. يمكنك حفظه لاحقاً
            من الإعدادات.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:justify-start">
          <Button onClick={save}>حفظ الدليل</Button>
          <Button variant="outline" onClick={() => setOpen(false)}>
            لاحقاً
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
