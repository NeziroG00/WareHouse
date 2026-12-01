import { api, type DateMode, type Item, type Movement, type MovementFilter, type Report } from "@/lib/api";
import { formatDateTime } from "@/lib/dates";
import { TYPE_LABEL } from "@/components/common";
import type { SheetData } from "@/components/report/ReportSheet";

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
          TYPE_LABEL[m.type],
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
