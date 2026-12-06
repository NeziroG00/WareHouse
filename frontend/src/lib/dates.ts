import type { DateMode } from "./api";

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
