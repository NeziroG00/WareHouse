import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label } from "@/components/ui";
import { ConfirmDialog } from "@/components/common";
import { cn, formatDate, formatTime } from "@/lib/shared";
import { api, errMsg, type CashSettings, type DateMode, type DiffStatus } from "@/cash/api";

/* ---------- أدوات التاريخ والمال ---------- */

export { dayRange, formatDate, formatDateTime, formatTime, monthRange } from "@/lib/shared";
export type { DateMode } from "@/lib/api";

const pad = (n: number) => String(n).padStart(2, "0");
const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];

/** "YYYY-MM-DD" لتاريخ محلي (اليوم افتراضياً). */
export function localDay(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "YYYY-MM" للشهر المحلي (الحالي افتراضياً). */
export function localMonth(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

/** اسم اليوم بالعربية لتاريخ "YYYY-MM-DD". */
export function weekdayName(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return "";
  return WEEKDAYS[new Date(y, m - 1, d).getDay()];
}

/** تاريخ "YYYY-MM-DD" بحسب إعداد العرض (ميلادي/هجري/الاثنان). */
export function formatDay(day: string, mode: DateMode): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return formatDate(new Date(y, m - 1, d, 12).toISOString(), mode);
}

/** مبلغ بأصغر وحدة → نص بفواصل آلاف وعدد ثابت من الخانات العشرية (مثل 1250500). */
export function formatMoney(minor: number, digits: number): string {
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const p = 10 ** digits;
  const whole = Math.floor(abs / p);
  const frac = abs % p;
  if (digits === 0 || frac === 0) return neg ? `-${whole}` : String(whole);
  const fraction = String(frac).padStart(digits, "0").replace(/0+$/, "");
  const s = `${whole}.${fraction}`;
  return neg ? `-${s}` : s;
}

/** مبلغ بأصغر وحدة → نص لحقل إدخال دون فواصل آلاف أو أصفار زائدة. */
export function toInput(minor: number, digits: number): string {
  return formatMoney(minor, digits);
}

/* ---------- إعدادات الصندوق ---------- */

const DEFAULTS: CashSettings = {
  currencyLabel: "ريال",
  minorDigits: 3,
  dateDisplay: "gregorian",
  timeFormat: "24",
  sheetIncludesExpenses: false,
};

const Ctx = createContext<{ settings: CashSettings; reload: () => Promise<void> }>({
  settings: DEFAULTS,
  reload: async () => {},
});

export function CashSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<CashSettings>(DEFAULTS);

  const reload = useCallback(async () => {
    try {
      setSettings(await api.settings.get());
    } catch {
      /* نبقى على القيم الافتراضية */
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return <Ctx.Provider value={{ settings, reload }}>{children}</Ctx.Provider>;
}

export function useCashSettings(): { settings: CashSettings; reload: () => Promise<void> } {
  return useContext(Ctx);
}

/* ---------- عناصر واجهة الصندوق ---------- */

export function TimeText({ iso }: { iso: string }) {
  const { settings } = useCashSettings();
  return (
    <span dir="ltr" className="tabular whitespace-nowrap">
      {formatTime(iso, settings.timeFormat)}
    </span>
  );
}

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

/* ---------- بطاقة إعدادات الصندوق ---------- */

const SHEET_OPTIONS: { value: boolean; title: string; hint: string }[] = [
  {
    value: false,
    title: "الكشف الورقي لا يشمل مصروفات الصندوق",
    hint: "المتوقع في الدرج = مبلغ الكشف − مصروفات الصندوق في الجلسة (الافتراضي).",
  },
  {
    value: true,
    title: "الكشف الورقي يشمل خصم المصروفات أصلاً",
    hint: "المتوقع في الدرج = مبلغ الكشف كما هو.",
  },
];

/** بطاقة إعدادات الصندوق داخل صفحة الإعدادات. */
export function CashSettingsCard() {
  const { settings, reload } = useCashSettings();
  const [currency, setCurrency] = useState(settings.currencyLabel);
  const [minorDigits, setMinorDigits] = useState(String(settings.minorDigits));
  const [dateDisplay, setDateDisplay] = useState<DateMode>(settings.dateDisplay);
  const [timeFormat, setTimeFormat] = useState<"12" | "24">(settings.timeFormat);
  const [includes, setIncludes] = useState(settings.sheetIncludesExpenses);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    setCurrency(settings.currencyLabel);
    setMinorDigits(String(settings.minorDigits));
    setDateDisplay(settings.dateDisplay);
    setTimeFormat(settings.timeFormat);
    setIncludes(settings.sheetIncludesExpenses);
  }, [settings]);

  const save = async () => {
    try {
      await api.settings.save({
        currencyLabel: currency,
        minorDigits: Number(minorDigits) || 0,
        dateDisplay,
        timeFormat,
        sheetIncludesExpenses: includes,
      });
      await reload();
      setConfirmOpen(false);
      toast.success("تم حفظ إعدادات الصندوق");
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>الصندوق</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
          <Label htmlFor="cash-currency">رمز العملة</Label>
          <Input id="cash-currency" className="w-32" value={currency} onChange={(e) => setCurrency(e.target.value)} />
        </div>

        <div className="space-y-2">
          <Label>طريقة حساب المتوقع عند إغلاق الجلسة</Label>
          <div className="space-y-2">
            {SHEET_OPTIONS.map((o) => (
              <button
                key={String(o.value)}
                type="button"
                onClick={() => setIncludes(o.value)}
                className={cn(
                  "block w-full rounded-md border p-3 text-start transition-colors",
                  includes === o.value ? "border-primary bg-accent" : "bg-background hover:bg-accent/50",
                )}
              >
                <div className="text-sm font-semibold">{o.title}</div>
                <div className="text-xs text-muted-foreground">{o.hint}</div>
              </button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            يؤثر على الإغلاقات الجديدة فقط؛ كل إغلاق سابق يحتفظ بالطريقة التي سُجّل بها.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label>تاريخ الصندوق</Label>
            <div className="flex flex-wrap gap-2">
              {([["gregorian", "ميلادي"], ["hijri", "هجري"], ["both", "الاثنان"]] as [DateMode, string][]).map(
                ([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setDateDisplay(value)}
                    className={cn(
                      "rounded-md border px-3 py-2 text-sm",
                      dateDisplay === value ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent",
                    )}
                  >
                    {label}
                  </button>
                ),
              )}
            </div>
          </div>
          <div className="space-y-2">
            <Label>ساعة الصندوق</Label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setTimeFormat("12")}
                className={cn(
                  "rounded-md border px-3 py-2 text-sm",
                  timeFormat === "12" ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent",
                )}
              >
                12 ساعة
              </button>
              <button
                type="button"
                onClick={() => setTimeFormat("24")}
                className={cn(
                  "rounded-md border px-3 py-2 text-sm",
                  timeFormat === "24" ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent",
                )}
              >
                24 ساعة
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="cash-minor-digits">خانات الكسور بعد الرقم</Label>
          <Input
            id="cash-minor-digits"
            dir="ltr"
            inputMode="numeric"
            className="w-28 text-start"
            value={minorDigits}
            onChange={(e) => setMinorDigits(e.target.value.replace(/\D/g, "").slice(0, 1))}
          />
          <p className="text-xs text-muted-foreground">تُعرض الكسور فقط إذا كان المبلغ يحتوي كسراً فعلياً.</p>
        </div>

        <Button onClick={() => setConfirmOpen(true)}>حفظ إعدادات الصندوق</Button>

        <ConfirmDialog
          open={confirmOpen}
          onOpenChange={setConfirmOpen}
          onConfirm={() => {
            void save();
          }}
          title="تأكيد حفظ الإعدادات"
          description="هل أنت متأكد أنك تريد حفظ إعدادات الصندوق؟"
        />
      </CardContent>
    </Card>
  );
}
