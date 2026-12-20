// واجهة وحدة الصندوق (internal/cash). هي الملف الوحيد في src/cash الذي يستورد bindings المولّدة من Wails.
// إن تغيّر مسار الـ bindings فعدّل سطر الاستيراد هنا فقط.
import {
  CashCorrectionService,
  CashExpenseService,
  CashExportService,
  CashReportService,
  CashSessionService,
  CashSettingsService,
  CashCustomerBalanceService,
} from "../../bindings/warehouse-app/internal/cash";

// أدوات مشتركة مع بقية البرنامج
export { errMsg } from "@/lib/api";
import type { DateMode } from "@/lib/api";
export type { DateMode } from "@/lib/api";

export type DiffStatus = "balanced" | "shortage" | "surplus";

export interface Snapshot {
  amountMinor: number;
  purpose: string;
  note: string;
  customerName: string;
  customerPhone: string;
  remainingMinor: number;
  paperMinor: number;
  countedMinor: number;
  diffMinor: number;
  shortageReason: string;
}

export interface Correction {
  id: number;
  entity: "expense" | "closing";
  entityId: number;
  sessionId: number;
  sessionAt: string;
  sessionLabel: string;
  reason: string;
  createdAt: string;
  before: Snapshot;
  after: Snapshot;
}

export interface Expense {
  id: number;
  sessionId: number;
  amountMinor: number;
  purpose: string;
  note: string;
  customerName: string;
  customerPhone: string;
  remainingMinor: number;
  createdAt: string;
  corrected: boolean;
  voided: boolean;
  originalAmountMinor: number;
  history: Correction[];
}

export interface Closing {
  id: number;
  sessionId: number;
  paperMinor: number;
  countedMinor: number;
  sheetIncludesExpenses: boolean;
  expensesMinor: number;
  payoutsMinor: number;
  debtsMinor?: number; // دَين داخل الجلسة (ليس تسليماً)
  expectedMinor: number;
  diffMinor: number;
  recordedDiffMinor: number;
  stale: boolean;
  status: DiffStatus;
  shortageReason: string;
  note: string;
  createdAt: string;
  corrected: boolean;
  history: Correction[];
}

export interface Session {
  id: number;
  label: string;
  status: "open" | "closed";
  openedAt: string;
  closedAt: string;
  expensesMinor: number;
  expenseCount: number;
  expenses: Expense[];
  payoutsMinor: number;
  debtsMinor?: number; // دَين داخل الجلسة (ليس تسليماً)
  payouts: Payout[];
  closing: Closing | null;
}

export interface DaySummary {
  date: string;
  sessionCount: number;
  closedCount: number;
  hasOpen: boolean;
  expensesMinor: number;
  shortageMinor: number;
  surplusMinor: number;
  correctionCount: number;
}

export interface Preview {
  valid: boolean;
  message: string;
  expensesMinor: number;
  payoutsMinor: number;
  debtsMinor?: number; // دَين داخل الجلسة (ليس تسليماً)
  expectedMinor: number;
  diffMinor: number;
  status: DiffStatus;
  sheetIncludesExpenses: boolean;
}

export interface CashSettings {
  currencyLabel: string;
  minorDigits: number;
  dateDisplay: DateMode;
  timeFormat: "12" | "24";
  sheetIncludesExpenses: boolean;
}

export interface RangeFilter {
  from: string;
  to: string;
}

export interface ReportData {
  totals: {
    sessions: number;
    expensesMinor: number;
    shortageMinor: number;
    surplusMinor: number;
    corrections: number;
  };
  days: DaySummary[];
  purposes: { purpose: string; count: number; totalMinor: number }[];
  diffs: {
    sessionId: number;
    at: string;
    label: string;
    diffMinor: number;
    status: "shortage" | "surplus";
    reason: string;
    note: string;
  }[];
}

const call = <T>(p: unknown) => p as Promise<T>;
const list = <T>(p: unknown) => (p as Promise<T[] | null>).then((r) => r ?? []);

// Go يعيد null بدل المصفوفة الفارغة أحياناً؛ نطبّع ذلك هنا مرة واحدة.
const fixExpense = (e: Expense): Expense => ({
  ...e,
  history: e.history ?? [],
});
const fixSession = (s: Session): Session => ({
  ...s,
  expenses: (s.expenses ?? []).map(fixExpense),
  payouts: s.payouts ?? [],
  closing: s.closing
    ? { ...s.closing, history: s.closing.history ?? [] }
    : null,
});
const fixSessionOrNull = (s: Session | null) => (s ? fixSession(s) : null);

export interface ExpenseInput {
  amount: string;
  purpose: string;
  note: string;
  customerName?: string;
  customerPhone?: string;
  remaining?: string;
}
export interface CorrectExpenseInput extends ExpenseInput {
  id: number;
  reason: string;
}
export interface CloseInput {
  label: string;
  paper: string;
  counted: string;
  shortageReason: string;
  note: string;
}
export interface CorrectClosingInput {
  closingId: number;
  paper: string;
  counted: string;
  shortageReason: string;
  note: string;
  reason: string;
}

export interface CustomerBalanceEntry {
  id: number;
  balanceId: number;
  expenseId: number;
  deltaMinor: number;
  remainingAfterMinor: number;
  reason: string;
  createdAt: string;
  kind: "increase" | "decrease" | "set" | "correction" | "";
  sessionId: number;
  drawerEffectMinor: number;
  correctsEntryId: number;
  paidMinor: number;
  corrected: boolean;
}

export interface CustomerBalance {
  id: number;
  customerName: string;
  customerPhone: string;
  direction: "customer_owes" | "owed_to_customer";
  remainingMinor: number;
  updatedAt: string;
  entries: CustomerBalanceEntry[];
}

export interface BalanceAdjustInput {
  id: number;
  customerName: string;
  customerPhone: string;
  amount: string;
  kind: "increase" | "decrease" | "set";
  method?: "drawer" | "outside";
  reason: string;
  direction?: "customer_owes" | "owed_to_customer";
  useSession?: boolean;
}

export interface CorrectPayoutInput {
  entryId: number;
  amount: string;
  reason: string;
}

export interface Payout {
  entryId: number;
  remainingAfterMinor: number;
  sessionId: number;
  kind: string;
  direction: string;
  deltaMinor: number;
  drawerEffectMinor: number;
  correctsEntryId: number;
  balanceId: number;
  customerName: string;
  customerPhone: string;
  paidMinor: number;
  originalMinor: number;
  corrected: boolean;
  voided: boolean;
  correctionReason: string;
  reason: string;
  createdAt: string;
}

export const api = {
  sessions: {
    current: () =>
      call<Session | null>(CashSessionService.Current()).then(fixSessionOrNull),
    lastClosed: () =>
      call<Session | null>(CashSessionService.LastClosed()).then(
        fixSessionOrNull,
      ),
    start: (label: string) =>
      call<Session>(CashSessionService.Start(label)).then(fixSession),
    day: (r: RangeFilter) =>
      list<Session>(CashSessionService.Day(r.from, r.to)).then((l) =>
        l.map(fixSession),
      ),
    days: (r: RangeFilter) =>
      list<DaySummary>(CashSessionService.Days(r.from, r.to)),
    preview: (v: { paper: string; counted: string; closingId?: number }) =>
      call<Preview>(
        CashSessionService.Preview({ closingId: 0, ...v } as never),
      ),
    close: (v: CloseInput) =>
      call<Session>(CashSessionService.Close(v as never)).then(fixSession),
    correctClosing: (v: CorrectClosingInput) =>
      call<Session>(CashSessionService.CorrectClosing(v as never)).then(
        fixSession,
      ),
  },
  expenses: {
    add: (v: ExpenseInput) => call<Expense>(CashExpenseService.Add(v as never)),
    correct: (v: CorrectExpenseInput) =>
      call<Expense>(CashExpenseService.Correct(v as never)).then(fixExpense),
    purposes: () => list<string>(CashExpenseService.Purposes()),
  },
  corrections: {
    list: (f: {
      from?: string;
      to?: string;
      entity?: string;
      limit?: number;
      offset?: number;
    }) =>
      call<{ rows: Correction[] | null; total: number }>(
        CashCorrectionService.List({
          from: "",
          to: "",
          entity: "",
          limit: 50,
          offset: 0,
          ...f,
        } as never),
      ).then((p) => ({ rows: p.rows ?? [], total: p.total })),
  },
  reports: {
    get: (r: RangeFilter) =>
      call<ReportData>(CashReportService.Get(r as never)).then((d) => ({
        ...d,
        days: d.days ?? [],
        purposes: d.purposes ?? [],
        diffs: d.diffs ?? [],
      })),
  },
  exports: {
    report: (r: RangeFilter) =>
      call<string>(CashExportService.Report(r as never)),
    expenses: (r: RangeFilter) =>
      call<string>(CashExportService.Expenses(r as never)),
    corrections: (r: RangeFilter) =>
      call<string>(CashExportService.Corrections(r as never)),
  },
  settings: {
    get: () => call<CashSettings>(CashSettingsService.Get()),
    save: (v: CashSettings) => call<void>(CashSettingsService.Save(v as never)),
  },
  customerBalances: {
    list: () => list<CustomerBalance>(CashCustomerBalanceService.List()),
    adjust: (v: BalanceAdjustInput) =>
      call<CustomerBalance>(CashCustomerBalanceService.Adjust(v as never)),
    correctPayout: (v: CorrectPayoutInput) =>
      call<CustomerBalance>(
        CashCustomerBalanceService.CorrectPayout(v as never),
      ),
    setDirection: (v: { id: number; direction: string }) =>
      call<CustomerBalance>(CashCustomerBalanceService.SetDirection(v as never)),
    renameAccount: (v: { id: number; name: string }) =>
      call<CustomerBalance>(CashCustomerBalanceService.RenameAccount(v as never)),
    correctDebt: (v: { entryId: number; amount: string; reason: string }) =>
      call<CustomerBalance>(CashCustomerBalanceService.CorrectDebt(v as never)),
  },
};
