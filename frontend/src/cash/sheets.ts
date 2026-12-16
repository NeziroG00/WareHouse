import type { Correction, CustomerBalance, DateMode, ReportData, Session } from "@/cash/api";
import { directionLabel, movementLabel } from "@/cash/movements";
import { formatDateTime, formatDay, formatTime, weekdayName } from "@/cash/ui";
import type { SheetData } from "@/components/ReportPrint";

type Fmt = (minor: number) => string;

const diffLabel = (minor: number, fmt: Fmt) =>
  minor < 0
    ? `عجز ${fmt(-minor)}`
    : minor > 0
      ? `زيادة ${fmt(minor)}`
      : "مطابق";

const sessionName = (s: Pick<Session, "id" | "label">) =>
  s.label || `جلسة ${s.id}`;

/** ورقة يوم واحد: جدول مصروفات لكل جلسة + ملخص الإغلاق. */
export function daySheet(
  day: string,
  sessions: Session[],
  fmt: Fmt,
  mode: DateMode,
): SheetData {
  const sections: SheetData["sections"] = [];
  for (const s of sessions) {
    const range = `${formatTime(s.openedAt)}${s.closedAt ? ` – ${formatTime(s.closedAt)}` : ""}`;
    sections.push({
      heading: `${sessionName(s)} (${range})${s.status === "open" ? " — مفتوحة" : ""}`,
      columns: ["الوقت", "الغرض", "المبلغ", "ملاحظات", "الحالة"],
      rows: s.expenses.map((e) => [
        formatTime(e.createdAt),
        e.purpose,
        e.voided ? `${fmt(e.originalAmountMinor)} (ملغاة)` : fmt(e.amountMinor),
        e.note || "—",
        e.corrected && !e.voided
          ? `مصحَّح — كان ${fmt(e.originalAmountMinor)}`
          : e.voided
            ? "ملغاة"
            : "",
      ]),
      emptyText: "لا توجد مصروفات",
    });
    if (s.payouts.length > 0) {
      sections.push({
        heading: "تسليم باقي زبائن (نقداً من الدرج)",
        columns: ["الوقت", "الزبون", "المبلغ", "ملاحظات", "الحالة"],
        rows: s.payouts.map((p) => [
          formatTime(p.createdAt),
          p.customerName,
          p.voided ? `${fmt(p.originalMinor)} (ملغاة)` : fmt(p.paidMinor),
          p.reason || "—",
          p.corrected && !p.voided
            ? `مصحَّح — كان ${fmt(p.originalMinor)}`
            : p.voided
              ? "ملغاة"
              : "",
        ]),
      });
    }
    const c = s.closing;
    const rows: string[][] = [["مجموع المصروفات", fmt(s.expensesMinor)]];
    if (s.payouts.length > 0)
      rows.push(["تسليم باقي زبائن", fmt(s.payoutsMinor)]);
      if ((s.debtsMinor ?? 0) > 0) rows.push(["دَين جديد داخل الجلسة", fmt(s.debtsMinor ?? 0)]);
    if (c) {
      rows.push(
        ["المبلغ في الكشف", fmt(c.paperMinor)],
        ["المتوقع في الدرج", fmt(c.expectedMinor)],
        ["الفعلي في الدرج", fmt(c.countedMinor)],
        ["الفرق", diffLabel(c.diffMinor, fmt)],
      );
      if (c.shortageReason) rows.push(["سبب الفرق", c.shortageReason]);
      if (c.note) rows.push(["ملاحظات", c.note]);
      if (c.corrected)
        rows.push(["تصحيح", "الإغلاق مصحَّح (راجع سجل التصحيحات)"]);
      if (c.stale)
        rows.push([
          "تنبيه",
          `الفرق عند التدوين كان ${diffLabel(c.recordedDiffMinor, fmt)}`,
        ]);
    }
    sections.push({ columns: ["البند", "القيمة"], rows, numbered: false });
  }
  return {
    title: "تقرير الصندوق اليومي",
    subtitle: `${weekdayName(day)} ${formatDay(day, mode)}`,
    sections,
  };
}

export function reportSheet(
  r: ReportData,
  subtitle: string,
  fmt: Fmt,
  mode: DateMode,
): SheetData {
  return {
    title: "تقرير الصندوق",
    subtitle,
    sections: [
      {
        heading: "الإجماليات",
        numbered: false,
        columns: ["البند", "القيمة"],
        rows: [
          ["عدد الجلسات", String(r.totals.sessions)],
          ["مجموع مصروفات الصندوق", fmt(r.totals.expensesMinor)],
          ["مجموع العجز", fmt(r.totals.shortageMinor)],
          ["مجموع الزيادة", fmt(r.totals.surplusMinor)],
          ["عدد التصحيحات", String(r.totals.corrections)],
        ],
      },
      {
        heading: "ملخص الأيام",
        columns: ["التاريخ", "الجلسات", "المصروفات", "العجز", "الزيادة"],
        rows: r.days.map((d) => [
          `${weekdayName(d.date)} ${formatDay(d.date, mode)}`,
          String(d.sessionCount),
          fmt(d.expensesMinor),
          d.shortageMinor ? fmt(d.shortageMinor) : "—",
          d.surplusMinor ? fmt(d.surplusMinor) : "—",
        ]),
        emptyText: "لا توجد جلسات في هذه الفترة",
      },
      {
        heading: "المصروفات حسب الغرض",
        columns: ["الغرض", "العدد", "الإجمالي"],
        rows: r.purposes.map((p) => [
          p.purpose,
          String(p.count),
          fmt(p.totalMinor),
        ]),
        emptyText: "لا توجد مصروفات في هذه الفترة",
      },
      {
        heading: "فروقات الإغلاق وأسبابها",
        columns: ["التاريخ", "الجلسة", "الفرق", "السبب"],
        rows: r.diffs.map((d) => [
          formatDateTime(d.at, mode),
          sessionName({ id: d.sessionId, label: d.label }),
          diffLabel(d.diffMinor, fmt),
          d.reason || "—",
        ]),
        emptyText: "لا توجد فروقات في هذه الفترة",
      },
    ],
  };
}

function snapText(c: Correction, side: "before" | "after", fmt: Fmt): string {
  const x = c[side];
  if (c.entity === "expense")
    return `${x.purpose} — ${x.amountMinor === 0 && side === "after" ? "ملغاة" : fmt(x.amountMinor)}`;
  return `كشف ${fmt(x.paperMinor)} / فعلي ${fmt(x.countedMinor)} / ${diffLabel(x.diffMinor, fmt)}`;
}

export function correctionsSheet(
  rows: Correction[],
  subtitle: string,
  fmt: Fmt,
  mode: DateMode,
): SheetData {
  return {
    title: "سجل التصحيحات",
    subtitle,
    orient: "landscape",
    sections: [
      {
        columns: ["وقت التصحيح", "الجلسة", "النوع", "قبل", "بعد", "السبب"],
        rows: rows.map((c) => [
          formatDateTime(c.createdAt, mode),
          sessionName({ id: c.sessionId, label: c.sessionLabel }),
          c.entity === "expense" ? "مصروف" : "إغلاق",
          snapText(c, "before", fmt),
          snapText(c, "after", fmt),
          c.reason,
        ]),
        emptyText: "لا توجد تصحيحات",
      },
    ],
  };
}

/** كشف حساب زبون واحد: جميع حركاته بالترتيب الزمني مع الرصيد بعد كل حركة. */
/** كشف جميع الذمم: إجماليات حسب الاتجاه، ثم الحسابات المفتوحة مرتبة بالرصيد. */
export function balancesSheet(rows: CustomerBalance[], fmt: Fmt, mode: DateMode): SheetData {
  const owed = rows.filter((r) => r.direction === "customer_owes");
  const toCust = rows.filter((r) => r.direction !== "customer_owes");
  const sum = (xs: CustomerBalance[]) => xs.reduce((s, r) => s + r.remainingMinor, 0);
  const open = rows.filter((r) => r.remainingMinor > 0).sort((a, b) => b.remainingMinor - a.remainingMinor);
  return {
    kind: "balances",
    title: "كشف الذمم",
    subtitle: `عدد الحسابات: ${rows.length}  |  المفتوحة: ${open.length}`,
    sections: [
      {
        columns: ["البند", "القيمة"],
        rows: [
          ["دَين على الزبائن (يدفعون لنا)", fmt(sum(owed))],
          ["باقي للزبائن (ندفع لهم)", fmt(sum(toCust))],
          ["عدد الحسابات المفتوحة", String(open.length)],
        ],
        numbered: false,
      },
      {
        heading: "الحسابات المفتوحة",
        columns: ["الزبون", "الهاتف", "النوع", "الرصيد", "آخر تحديث"],
        rows: open.map((r) => [
          r.customerName,
          r.customerPhone || "—",
          directionLabel(r.direction),
          fmt(r.remainingMinor),
          formatDateTime(r.updatedAt, mode),
        ]),
        emptyText: "لا توجد حسابات مفتوحة.",
        numbered: true,
      },
    ],
  };
}

export function customerSheet(r: CustomerBalance, fmt: Fmt, mode: DateMode): SheetData {
  const chrono = [...r.entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id);
  const up = r.entries.reduce((sum, e) => sum + (e.deltaMinor > 0 ? e.deltaMinor : 0), 0);
  const down = r.entries.reduce((sum, e) => sum + (e.deltaMinor < 0 ? -e.deltaMinor : 0), 0);
  const isDebt = r.direction === "customer_owes";
  return {
    kind: "statement",
    title: `كشف حساب: ${r.customerName}`,
    subtitle: [r.customerPhone, directionLabel(r.direction), `الرصيد الحالي: ${fmt(r.remainingMinor)}`]
      .filter(Boolean)
      .join("  |  "),
    sections: [
      {
        columns: ["البند", "القيمة"],
        rows: [
          ["نوع الحساب", directionLabel(r.direction)],
          [isDebt ? "إجمالي الدَين المضاف" : "إجمالي الباقي المضاف", fmt(up)],
          [isDebt ? "إجمالي التسديدات (نقداً وغيره)" : "إجمالي التسليمات والتسويات", fmt(down)],
          ["الرصيد الحالي", fmt(r.remainingMinor)],
          ["عدد الحركات", String(r.entries.length)],
        ],
        numbered: false,
      },
      {
        heading: "الحركات",
        columns: ["التاريخ", "النوع", "المبلغ", "الباقي بعدها", "الجلسة", "ملاحظات"],
        rows: chrono.map((e) => [
          formatDateTime(e.createdAt, mode),
          movementLabel(e.kind, r.direction, e.drawerEffectMinor),
          fmt(Math.abs(e.deltaMinor)),
          fmt(e.remainingAfterMinor),
          e.sessionId > 0 ? `#${e.sessionId}` : "—",
          e.reason || "—",
        ]),
        emptyText: "لا توجد حركات لهذا الزبون.",
        numbered: true,
      },
    ],
  };
}
