import { api } from "@/lib/api";
import { DEFAULT_TEMPLATE, normalizeTemplate, type PrintTemplate } from "@/lib/context";

/** تفضيلات الطباعة لكل تقرير على حدة. */
export interface PrintPref {
  layout: "normal" | "landscape" | "table";
  summary: boolean;
}

const DEFAULT: PrintPref = { layout: "normal", summary: false };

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

/** قالب طابعة الفواتير منفصل عن قالب A4، ويُحفظ في ملف الإعدادات. */
export async function loadReceiptTemplate(): Promise<PrintTemplate> {
  const all = await readAll();
  return normalizeTemplate({ ...DEFAULT_TEMPLATE, tpl: "rcCenter", size: "80x82", ...((all.receiptTemplate ?? {}) as object) });
}

export async function saveReceiptTemplate(t: PrintTemplate): Promise<void> {
  const all = await readAll();
  await api.backup.setUIPrefs(JSON.stringify({ ...all, receiptTemplate: { ...t, size: "80x82" } }));
}
