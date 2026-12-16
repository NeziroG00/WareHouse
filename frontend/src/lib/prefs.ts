import { api } from "@/lib/api";
import { DEFAULT_TEMPLATE, normalizeTemplate, type PrintTemplate } from "@/lib/context";

/** تفضيلات الطباعة لكل تقرير على حدة. */
export interface PrintPref {
  layout: "normal" | "landscape" | "table";
  summary: boolean;
  summaryRows: number;
}

/** افتراضيات قالب الفاتورة الحرارية: هوامش ضيقة ونص أكبر. */
export const RECEIPT_DEFAULTS = {
  tpl: "rcCenter",
  size: "80x82",
  ms: 2,
  mt: 0,
  scale: 1,
  rcWidth: 80,
  rcHeight: 120,
  weights: { org: 900, title: 900, meta: 700, body: 700 },
} as const;

const DEFAULT: PrintPref = { layout: "normal", summary: false, summaryRows: 5 };

async function readAll(): Promise<Record<string, unknown>> {
  try {
    return JSON.parse(await api.backup.uiPrefs()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** يقرأ تفضيلات تقرير واحد من قسمه في ملف الإعدادات. */
export async function loadPrefs(kind: string): Promise<PrintPref> {
  const all = await readAll();
  const print = (all.print ?? {}) as Record<string, Partial<PrintPref>>;
  return { ...DEFAULT, ...(print[kind] ?? {}) };
}

/** يحفظ تفضيلات تقرير واحد في قسمه، ويترك بقية الأقسام كما هي. */
export async function savePrefs(kind: string, pref: PrintPref): Promise<void> {
  const all = await readAll();
  const print = { ...((all.print ?? {}) as Record<string, PrintPref>), [kind]: pref };
  await api.backup.setUIPrefs(JSON.stringify({ ...all, print }));
}

/** فلتر «المفتوحة فقط» في الذمم: مفعّل افتراضياً، ويُحفظ في ملف الإعدادات. */
export async function loadBalancesOnlyOpen(): Promise<boolean> {
  const all = await readAll();
  return typeof all.balancesOnlyOpen === "boolean" ? all.balancesOnlyOpen : true;
}

export async function saveBalancesOnlyOpen(value: boolean): Promise<void> {
  const all = await readAll();
  await api.backup.setUIPrefs(JSON.stringify({ ...all, balancesOnlyOpen: value }));
}

/** قالب طابعة الفواتير منفصل عن قالب A4، ويُحفظ في ملف الإعدادات. */
export async function loadReceiptTemplate(): Promise<PrintTemplate> {
  const all = await readAll();
  return normalizeTemplate({ ...DEFAULT_TEMPLATE, ...RECEIPT_DEFAULTS, ...((all.receiptTemplate ?? {}) as object), size: "80x82" });
}

export async function saveReceiptTemplate(t: PrintTemplate): Promise<void> {
  const all = await readAll();
  await api.backup.setUIPrefs(JSON.stringify({ ...all, receiptTemplate: { ...t, size: "80x82" } }));
}
