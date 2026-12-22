import { api } from "@/lib/api";
import { DEFAULT_TEMPLATE, normalizeTemplate, type PrintTemplate } from "@/lib/context";
import type { ThermalOptions } from "@/lib/thermal";
import { DEFAULT_THERMAL_OPTIONS } from "@/lib/thermal";

/** تفضيلات الطباعة لكل تقرير على حدة. */
export interface PrintPref {
  layout: "normal" | "landscape" | "table";
  summary: boolean;
  summaryRows: number;
  /** فهرس الأعمدة المخفية في الفاتورة (لا تظهر في العرض ولا في الطباعة) */
  hidden?: number[];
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

/** خيارات الطباعة الحرارية: القطع والدرج وعدد النسخ */
export async function loadThermalOptions(): Promise<ThermalOptions> {
  const all = await readAll();
  const v = (all.thermalOptions ?? {}) as Partial<ThermalOptions>;
  return {
    cut: v.cut === "full" || v.cut === "none" ? v.cut : DEFAULT_THERMAL_OPTIONS.cut,
    drawer: v.drawer === true,
    copies: Math.min(3, Math.max(1, Math.round(Number(v.copies)) || 1)),
  };
}

export async function saveThermalOptions(o: ThermalOptions): Promise<void> {
  const all = await readAll();
  await api.backup.setUIPrefs(JSON.stringify({ ...all, thermalOptions: o }));
}

/** عنوان الطابعة الحرارية (مثل tcp:192.168.1.50 أو cups:اسم) */
export async function loadThermalTarget(): Promise<string> {
  const all = await readAll();
  return typeof all.thermalTarget === "string" ? all.thermalTarget : "";
}

export async function saveThermalTarget(value: string): Promise<void> {
  const all = await readAll();
  await api.backup.setUIPrefs(JSON.stringify({ ...all, thermalTarget: value }));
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

/** صلاحيات المستخدم العادي، يحددها الوضع الإداري. الافتراضي: يُسمح بتعديل القوالب. */
export interface Permissions {
  templates: boolean;
}

export async function loadPermissions(): Promise<Permissions> {
  const all = await readAll();
  return { templates: true, ...((all.permissions ?? {}) as Partial<Permissions>) };
}

export async function savePermissions(p: Permissions): Promise<void> {
  const all = await readAll();
  await api.backup.setUIPrefs(JSON.stringify({ ...all, permissions: p }));
}
