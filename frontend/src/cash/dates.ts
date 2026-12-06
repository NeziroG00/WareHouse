// أدوات التاريخ للصندوق: تعيد تصدير ما في @/lib/dates وتضيف مساعدات اليوم/الشهر.
import { formatDate } from "@/lib/dates";
import type { DateMode } from "@/lib/api";

export { dayRange, formatDate, formatDateTime, formatTime, monthRange } from "@/lib/dates";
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
