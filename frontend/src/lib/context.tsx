import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, type Settings } from "@/lib/api";

/* ---------- إعدادات المخزن ---------- */

const DEFAULTS: Settings = { dateDisplay: "gregorian", timeFormat: "24", defaultWarnPercent: 20 };

const SettingsCtx = createContext<{ settings: Settings; reload: () => Promise<void> }>({
  settings: DEFAULTS,
  reload: async () => {},
});

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);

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

  return <SettingsCtx.Provider value={{ settings, reload }}>{children}</SettingsCtx.Provider>;
}

export const useSettings = () => useContext(SettingsCtx);

/* ---------- إجراءات التطبيق والتنقل ---------- */

export type PageKey =
  | "dashboard"
  | "items"
  | "movements"
  | "returns"
  | "inventory"
  | "reports"
  | "lookups"
  | "template"
  | "receiptTemplate"
  | "settings"
  | "cashCurrent"
  | "cashDays"
  | "cashReports"
  | "cashCorrections"
  | "accountsCustomers"
  | "accountsLedger"
  | "accountsReports";

export interface AppActions {
  openMovement: () => void;
  openCashExpense: () => void;
  openCashClose: () => void;
  goTo: (page: PageKey) => void;
}

const AppActionsContext = createContext<AppActions | null>(null);

export function AppActionsProvider({ value, children }: { value: AppActions; children: ReactNode }) {
  return <AppActionsContext.Provider value={value}>{children}</AppActionsContext.Provider>;
}

export function useAppActions(): AppActions {
  const value = useContext(AppActionsContext);
  if (!value) throw new Error("useAppActions يجب استخدامه داخل AppActionsProvider");
  return value;
}

/* ---------- قالب الطباعة ---------- */

export type TplKind = "right" | "center" | "letter" | "band" | "ledger" | "rcCenter" | "rcList";
const TPL_KEYS: TplKind[] = ["right", "center", "letter", "band", "ledger", "rcCenter", "rcList"];

/** سمك الخط لكل جزء من القالب (قيم CSS). */
export const WEIGHTS = [400, 700, 900] as const;
export type Weight = (typeof WEIGHTS)[number];
export const WEIGHT_NAME: Record<Weight, string> = { 400: "عادي", 700: "عريض", 900: "عريض جداً" };
export const SCALES = [0.9, 1, 1.15, 1.3] as const;
export const SCALE_NAME: Record<number, string> = { 0.9: "صغير", 1: "عادي", 1.15: "كبير", 1.3: "كبير جداً" };

function clampNum(v: unknown, min: number, max: number, d: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
}

export const WEIGHT_LABELS: Record<"org" | "title" | "meta" | "body", string> = {
  org: "اسم المطعم",
  title: "عنوان التقرير",
  meta: "التاريخ والبيانات",
  body: "نص الجدول",
};
export type PaperSize = "A4" | "A5" | "80x82";
/** مقاسات شائعة لورق الطابعات الحرارية، والعرض الحر مسموح بين 40 و120 ملم. */
export const RC_PRESETS = [58, 60, 70, 72, 76, 80, 90] as const;
export type RcWidth = number;
export type Orient = "portrait" | "landscape";

export interface PrintTemplate {
  tpl: TplKind;
  color: string;
  size: PaperSize;
  orient: Orient;
  org: string;
  orgLine: string;
  showDate: boolean;
  logo: string; // data: URL أو ""
  bg: string; // data: URL أو ""
  sign: boolean;
  signNames: string;
  footer: string;
  weights: { org: Weight; title: Weight; meta: Weight; body: Weight };
  /** هامش أعلى وهامش جانبي بالمليمتر، وحجم النص (معامل ضرب) */
  mt: number;
  ms: number;
  scale: number;
  /** عرض ورق الطابعة الحرارية بالمليمتر وارتفاع الفاتورة */
  rcWidth: RcWidth;
  rcHeight: number;
  /** CSS متقدم يكتبه المختص (يظهر في الوضع الإداري فقط) */
  customCss: string;
  /** أقسام يخفيها الوضع الإداري عن المستخدم العادي (بعناوين الأقسام) */
  hiddenSections: string[];
}

export const DEFAULT_TEMPLATE: PrintTemplate = {
  tpl: "right",
  color: "#1f2a44",
  size: "A4",
  orient: "portrait",
  org: "اسم المطعم",
  orgLine: "",
  showDate: true,
  logo: "",
  bg: "",
  sign: false,
  signNames: "أمين المخزن، المدير",
  footer: "",
  weights: { org: 700, title: 700, meta: 400, body: 400 },
  mt: 0,
  ms: 12,
  scale: 1,
  rcWidth: 80,
  rcHeight: 120,
  customCss: "",
  hiddenSections: [],
};

export const TEMPLATE_LABELS: { key: TplKind; label: string; hint: string }[] = [
  { key: "right", label: "شعار يمين", hint: "الشعار والاسم في اليمين والتاريخ في اليسار" },
  { key: "center", label: "شعار وسط", hint: "الشعار والاسم في الوسط" },
  { key: "letter", label: "ترويسة رسمية", hint: "نص يمين، شعار وسط، بيانات يسار" },
  { key: "band", label: "شريط ملون", hint: "ترويسة بلون المؤسسة على عرض الورقة" },
  { key: "ledger", label: "دفتري", hint: "خط سفلي ملون وعنوان بخط جانبي" },
  { key: "rcCenter", label: "فاتورة وسط", hint: "فاتورة حرارية بترويسة في الوسط" },
  { key: "rcList", label: "فاتورة قائمة", hint: "فاتورة حرارية مرتبة من اليمين" },
];

export const SWATCHES = ["#1f2a44", "#111827", "#14532d", "#7f1d1d", "#44403c"];

/** أبعاد الورق بالمليمتر [العرض، الارتفاع] في الوضع الطولي */
export const PAPER: Record<PaperSize, [number, number]> = {
  A4: [210, 297],
  A5: [148, 210],
  "80x82": [80, 82],
};

export function paperMm(size: PaperSize, orient: Orient, rc?: { w: number; h: number }): { w: number; h: number } {
  const [a, b] = PAPER[size];
  // ورق الفواتير يحدده عرض الطابعة وطول الفاتورة، ولا يدعم القلب العرضي.
  if (size === "80x82") return rc ?? { w: a, h: b };
  return orient === "landscape" ? { w: b, h: a } : { w: a, h: b };
}

const str = (v: unknown, d: string, max: number) => (typeof v === "string" ? v.slice(0, max) : d);
const img = (v: unknown) => (typeof v === "string" && v.startsWith("data:image/") ? v : "");

function pickWeight(src: unknown, k: "org" | "title" | "meta" | "body", d: Weight): Weight {
  const v = (src && typeof src === "object" ? (src as Record<string, unknown>)[k] : undefined) as unknown;
  return WEIGHTS.includes(v as Weight) ? (v as Weight) : d;
}

/** يقبل أي قيمة محفوظة ويعيد قالباً سليماً (قيم ناقصة أو تالفة تُستبدل بالافتراضية). */
export function normalizeTemplate(raw: unknown): PrintTemplate {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_TEMPLATE;
  return {
    tpl: TPL_KEYS.includes(r.tpl as TplKind) ? (r.tpl as TplKind) : d.tpl,
    color: typeof r.color === "string" && /^#[0-9a-fA-F]{6}$/.test(r.color) ? r.color : d.color,
    size: r.size === "A5" ? "A5" : r.size === "80x82" ? "80x82" : "A4",
    orient: r.orient === "landscape" ? "landscape" : "portrait",
    org: str(r.org, d.org, 80),
    orgLine: str(r.orgLine, d.orgLine, 100),
    showDate: typeof r.showDate === "boolean" ? r.showDate : d.showDate,
    logo: img(r.logo),
    bg: img(r.bg),
    sign: typeof r.sign === "boolean" ? r.sign : d.sign,
    signNames: str(r.signNames, d.signNames, 120),
    footer: str(r.footer, d.footer, 160),
    mt: clampNum(r.mt, 0, 30, d.mt),
    ms: clampNum(r.ms, 0, 30, d.ms),
    scale: (SCALES as readonly number[]).includes(Number(r.scale)) ? Number(r.scale) : d.scale,
    rcWidth: clampNum(r.rcWidth, 40, 120, d.rcWidth),
    rcHeight: clampNum(r.rcHeight, 60, 400, d.rcHeight),
    customCss: str(r.customCss, d.customCss, 4000),
    hiddenSections: Array.isArray(r.hiddenSections)
      ? r.hiddenSections.filter((x): x is string => typeof x === "string").slice(0, 30)
      : d.hiddenSections,
    weights: {
      org: pickWeight(r.weights, "org", d.weights.org),
      title: pickWeight(r.weights, "title", d.weights.title),
      meta: pickWeight(r.weights, "meta", d.weights.meta),
      body: pickWeight(r.weights, "body", d.weights.body),
    },
  };
}

interface TplCtx {
  template: PrintTemplate;
  loaded: boolean;
  save: (t: PrintTemplate) => Promise<void>;
  reset: () => Promise<void>;
}

const TemplateCtx = createContext<TplCtx>({
  template: DEFAULT_TEMPLATE,
  loaded: false,
  save: async () => {},
  reset: async () => {},
});

export function TemplateProvider({ children }: { children: ReactNode }) {
  const [template, setTemplate] = useState(DEFAULT_TEMPLATE);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api.template
      .get()
      .then((js) => {
        if (js) {
          try {
            setTemplate(normalizeTemplate(JSON.parse(js)));
          } catch {
            /* قالب تالف: نبقى على الافتراضي */
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const save = useCallback(async (t: PrintTemplate) => {
    const n = normalizeTemplate(t);
    await api.template.save(JSON.stringify(n));
    setTemplate(n);
  }, []);

  const reset = useCallback(async () => {
    await api.template.save("");
    setTemplate(DEFAULT_TEMPLATE);
  }, []);

  const value = useMemo(() => ({ template, loaded, save, reset }), [template, loaded, save, reset]);
  return <TemplateCtx.Provider value={value}>{children}</TemplateCtx.Provider>;
}

export const useTemplate = () => useContext(TemplateCtx);
