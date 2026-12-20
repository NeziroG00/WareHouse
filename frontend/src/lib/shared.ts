import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { api, type DateMode, type Item, type Movement, type MovementFilter, type Report } from "@/lib/api";
import { TYPE_LABEL, typeLabelOf } from "@/components/common";
import type { SheetData } from "@/components/ReportPrint";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/* ---------- التواريخ ---------- */

const pad = (n: number) => String(n).padStart(2, "0");

function makeHijri() {
  for (const cal of ["islamic-umalqura", "islamic"]) {
    try {
      return new Intl.DateTimeFormat(`en-u-ca-${cal}`, { year: "numeric", month: "2-digit", day: "2-digit" });
    } catch {
      /* جرّب التقويم التالي */
    }
  }
  return null;
}
const hijriFmt = makeHijri();

function gregorian(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function hijri(d: Date) {
  if (!hijriFmt) return "";
  const p: Record<string, string> = {};
  for (const x of hijriFmt.formatToParts(d)) p[x.type] = x.value;
  return `${p.year}/${p.month}/${p.day} هـ`;
}

/** تاريخ بحسب الإعداد: ميلادي أو هجري أو الاثنان. الأرقام لاتينية دائماً. */
export function formatDate(iso: string, mode: DateMode): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  if (mode === "hijri") return hijri(d);
  if (mode === "both") return `${gregorian(d)} · ${hijri(d)}`;
  return gregorian(d);
}

export function formatTime(iso: string, timeFormat: "12" | "24" = "24"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  if (timeFormat === "12") {
    const hour = d.getHours();
    const period = hour >= 12 ? "م" : "ص";
    const displayHour = hour % 12 || 12;
    return `${pad(displayHour)}:${pad(d.getMinutes())} ${period}`;
  }
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDateTime(iso: string, mode: DateMode, timeFormat: "12" | "24" = "24"): string {
  return `${formatDate(iso, mode)} ${formatTime(iso, timeFormat)}`;
}

/** حدود يوم محلي "YYYY-MM-DD" كلحظات ISO (البداية شاملة، النهاية غير شاملة). */
export function dayRange(day: string): { from: string; to: string } | null {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return null;
  return { from: new Date(y, m - 1, d).toISOString(), to: new Date(y, m - 1, d + 1).toISOString() };
}

/** حدود شهر محلي "YYYY-MM". */
export function monthRange(month: string): { from: string; to: string } | null {
  const [y, m] = month.split("-").map(Number);
  if (!y || !m) return null;
  return { from: new Date(y, m - 1, 1).toISOString(), to: new Date(y, m, 1).toISOString() };
}

/** نطاق فترة موحّد: today | week (آخر 7 أيام) | day | month | custom (من–إلى) | all */
export function periodRange(
  period: string,
  day: string,
  month: string,
  from: string,
  to: string,
): { from: string; to: string } | null {
  const now = new Date();
  const ymd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  if (period === "today") return dayRange(ymd(now));
  if (period === "week") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    return { from: start.toISOString(), to: end.toISOString() };
  }
  if (period === "day") return day ? dayRange(day) : null;
  if (period === "month") return month ? monthRange(month) : null;
  if (period === "custom") {
    if (!from || !to) return null;
    const a = dayRange(from);
    const b = dayRange(to);
    if (!a || !b || b.to <= a.from) return null;
    return { from: a.from, to: b.to };
  }
  return null;
}

/* ---------- بناء جداول تقارير المخزن للطباعة ---------- */

const join = (parts: (string | undefined | false)[]) => parts.filter(Boolean).join(" · ");

const ALERT_TEXT = { low: "عجز", near: "قارب على النفاد", ok: "متوفر" } as const;

export function stockSheet(items: Item[], subtitleParts: string[]): SheetData {
  return {
    title: "تقرير أرصدة المخزون",
    subtitle: join(subtitleParts),
    sections: [
      {
        columns: ["الصنف", "المستودع", "الرصيد", "الحد الأدنى", "الحالة"],
        rows: items.map((i) => [i.name, i.warehouseName, i.balanceText, i.minText || "—", ALERT_TEXT[i.alert]]),
        emptyText: "لا توجد أصناف",
      },
    ],
  };
}

function target(m: Movement): string {
  if (m.type === "out") return m.department || "—";
  if (m.type === "transfer_out") return m.counterpartWarehouse ? `إلى: ${m.counterpartWarehouse}` : "—";
  if (m.type === "transfer_in") return m.counterpartWarehouse ? `من: ${m.counterpartWarehouse}` : "—";
  return "—";
}

const MAX_PRINT_ROWS = 2000;
const CHUNK = 500;

/** يجلب الحركات المطابقة للفلاتر (حتى 2000 حركة) ويبني ورقة التقرير. */
export async function movementsSheet(
  filters: Partial<MovementFilter>,
  mode: DateMode,
  subtitleParts: string[],
): Promise<SheetData> {
  const rows: Movement[] = [];
  let total = 0;
  while (rows.length < MAX_PRINT_ROWS) {
    const p = await api.movements.list({ ...filters, limit: CHUNK, offset: rows.length });
    total = p.total;
    rows.push(...p.rows);
    if (p.rows.length < CHUNK || rows.length >= total) break;
  }
  const arrow = (m: Movement) => (m.delta > 0 ? "▲ " : m.delta < 0 ? "▼ " : "") + m.deltaText;
  return {
    title: "سجل حركات المخزون",
    subtitle: join([...subtitleParts, total > rows.length ? `أحدث ${rows.length} من ${total} حركة` : ""]),
    orient: "landscape",
    sections: [
      {
        columns: ["التاريخ", "الصنف", "المستودع", "النوع", "الكمية", "القسم / الجهة", "الرصيد بعد الحركة", "ملاحظة"],
        rows: rows.map((m) => [
          formatDateTime(m.createdAt, mode),
          m.itemName,
          m.warehouseName,
          typeLabelOf(m.type, m.subType),
          arrow(m),
          target(m),
          m.balanceAfterText,
          m.note || "—",
        ]),
        emptyText: "لا توجد حركات",
      },
    ],
  };
}

const COUNT_LABEL: Record<string, string> = { ...TYPE_LABEL, transfer: "تحويل" };
const COUNT_ORDER = ["in", "out", "transfer", "waste", "adjust"];

export function reportSheet(report: Report, subtitleParts: string[]): SheetData {
  const counts = new Map(report.counts.map((c) => [c.type, c.count]));
  return {
    title: "تقرير الاستهلاك والتالف",
    subtitle: join(subtitleParts),
    sections: [
      {
        heading: "الاستهلاك حسب القسم",
        columns: ["القسم", "الصنف", "المستودع", "الكمية المصروفة"],
        rows: report.consumption.map((r) => [r.department || "—", r.itemName, r.warehouseName, r.totalText]),
        emptyText: "لا يوجد صرف في هذه الفترة",
      },
      {
        heading: "التالف والهالك",
        columns: ["الصنف", "المستودع", "الكمية التالفة"],
        rows: report.waste.map((r) => [r.itemName, r.warehouseName, r.totalText]),
        emptyText: "لا يوجد تالف في هذه الفترة",
      },
      {
        heading: "عدد الحركات حسب النوع",
        columns: ["النوع", "العدد"],
        rows: COUNT_ORDER.map((t) => [COUNT_LABEL[t], String(counts.get(t) ?? 0)]),
        numbered: false,
      },
    ],
  };
}
