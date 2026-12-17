import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { RC_PRESETS } from "@/lib/context";
import { toast } from "sonner";
import { Button, Card, Input } from "@/components/ui";
import { ConfirmDialog, PageHeader } from "@/components/common";
import { ReportSheet, ScaledPaper, SHEET_CSS, type SheetData } from "@/components/ReportPrint";
import { api, errMsg } from "@/lib/api";
import { loadPermissions } from "@/lib/prefs";
import { cn, formatDate, formatDateTime } from "@/lib/shared";
import {
  loadReceiptTemplate,
  loadThermalOptions,
  loadThermalTarget,
  RECEIPT_DEFAULTS,
  saveReceiptTemplate,
  saveThermalOptions,
  saveThermalTarget,
} from "@/lib/prefs";
import { DEFAULT_THERMAL_OPTIONS, printThermalSheet, widthDots, type ThermalOptions } from "@/lib/thermal";
import {
  DEFAULT_TEMPLATE,
  normalizeTemplate,
  paperMm,
  SCALE_NAME,
  SCALES,
  SWATCHES,
  TEMPLATE_LABELS,
  useAppActions,
  useSettings,
  useTemplate,
  WEIGHT_LABELS,
  WEIGHT_NAME,
  WEIGHTS,
  type Orient,
  type PaperSize,
  type PrintTemplate,
  type TplKind,
} from "@/lib/context";

/** يصغّر الصورة ويعيدها كنص data: ليبقى القالب المحفوظ خفيفاً. */
function readImage(file: File, maxW: number, maxH: number, mime: "image/png" | "image/jpeg"): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) return reject(new Error("الملف المختار ليس صورة"));
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("تعذّرت قراءة الصورة"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("تعذّر فتح الصورة"));
      img.onload = () => {
        const k = Math.min(1, maxW / img.width, maxH / img.height);
        const cv = document.createElement("canvas");
        cv.width = Math.max(1, Math.round(img.width * k));
        cv.height = Math.max(1, Math.round(img.height * k));
        const ctx = cv.getContext("2d");
        if (!ctx) return reject(new Error("تعذّر معالجة الصورة"));
        if (mime === "image/jpeg") {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, cv.width, cv.height);
        }
        ctx.drawImage(img, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL(mime, 0.88));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

const SAMPLE: SheetData = {
  title: "عنوان التقرير",
  subtitle: "كل المستودعات · نموذج للمعاينة",
  sections: [
    {
      columns: ["الصنف", "المستودع", "الرصيد", "الحد الأدنى", "الحالة"],
      rows: [
        ["سكر", "المخزن الرئيسي", "2 كيس و 15 كيلو", "50 كيلو", "متوفر"],
        ["زيت طبخ", "المخزن الرئيسي", "4 جالون", "10 جالون", "عجز"],
        ["أرز بسمتي", "المخزن الرئيسي", "1 كيس و 5 كيلو", "30 كيلو", "قارب على النفاد"],
        ["دجاج مجمد", "المجمدات", "36 كيلو", "20 كيلو", "متوفر"],
        ["طماطم", "المبرّدات", "12 كيلو", "15 كيلو", "عجز"],
        ["جبن موزاريلا", "المبرّدات", "8 كيلو", "5 كيلو", "متوفر"],
      ],
    },
  ],
};

const SAMPLE_RECEIPT: SheetData = {
  title: "فاتورة رقم 105",
  subtitle: "الكاشير: أحمد · طاولة 4",
  sections: [
    {
      columns: ["الصنف", "الكمية", "السعر"],
      rows: [
        ["شاورما دجاج", "2", "12.000"],
        ["بطاطس مقلية", "1", "3.000"],
        ["بيبسي", "2", "2.000"],
      ],
    },
    {
      columns: ["البند", "القيمة"],
      numbered: false,
      rows: [
        ["الإجمالي", "17.000"],
        ["المدفوع", "20.000"],
        ["الباقي", "3.000"],
      ],
    },
  ],
};

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-sm text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4" />
      {children}
    </label>
  );
}

function ImagePicker({
  value,
  onPick,
  onClear,
  busy,
}: {
  value: string;
  onPick: (f: File) => void;
  onClear: () => void;
  busy?: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      {value && <img src={value} alt="" className="h-10 max-w-24 rounded border object-contain" />}
      <Button asChild variant="outline" size="sm" disabled={busy}>
        <label className="cursor-pointer">
          اختيار صورة
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) onPick(f);
            }}
          />
        </label>
      </Button>
      {value && (
        <Button variant="ghost" size="sm" onClick={onClear}>
          إزالة
        </Button>
      )}
    </div>
  );
}

/** مجموعة إعدادات قابلة للطيّ: تُنظّم البطاقة الطويلة إلى أقسام واضحة. */
/** حالة الوضع الإداري وإخفاء الأقسام، تصل إلى كل قسم داخل المحرر. */
const SectionCtx = createContext<{ admin: boolean; hidden: string[]; toggle: (id: string) => void }>({
  admin: false,
  hidden: [],
  toggle: () => {},
});

function Group({ title, defaultOpen = true, children }: { title: string; defaultOpen?: boolean; children: ReactNode }) {
  const { admin, hidden, toggle } = useContext(SectionCtx);
  const isHidden = hidden.includes(title);
  if (isHidden && !admin) return null;
  return (
    <details open={defaultOpen} className={cn("rounded-md border", isHidden && "opacity-60")}>
      <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-sm font-semibold select-none">
        {title}
        {admin && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              toggle(title);
            }}
            className="rounded px-2 py-0.5 text-xs font-normal text-muted-foreground hover:bg-accent"
          >
            {isHidden ? "إظهار للمستخدم" : "إخفاء عن المستخدم"}
          </button>
        )}
      </summary>
      <div className="space-y-3 border-t p-3">{children}</div>
    </details>
  );
}

/** كود CSS الافتراضي للتصميم الحالي، يُعرض للتعديل ويُعاد إليه بزر إعادة الضبط. */
function defaultDesignCss(t: PrintTemplate): string {
  return [
    `/* التصميم: ${t.tpl} */`,
    `.rs-sheet { --accent: ${t.color}; }`,
    `.rs-title { font-weight: var(--w-title, 700); }`,
    `.rs-org { font-weight: var(--w-org, 700); }`,
    `.rs-meta { font-weight: var(--w-meta, 400); }`,
  ].join("\n");
}

const SELECT_CLS = "h-9 w-full rounded-md border bg-background px-2 text-sm";

/** يختار قيمة من قائمة أزرار قصيرة، بنفس شكل أزرار القوالب. */
function Pills<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-md border px-2.5 py-1.5 text-xs transition-colors",
            value === o.value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const NORMAL_KEYS: TplKind[] = ["right", "center", "letter", "band", "ledger"];
const RECEIPT_KEYS: TplKind[] = ["rcCenter", "rcList"];

/** قسم قالب واحد بنفس شكل الصفحة القديمة: بطاقة الإعدادات يميناً والمعاينة بجانبها. */
function TemplateSection({
  title,
  description,
  receipt,
  saved,
  onSave,
  onReset,
}: {
  title: string;
  description: string;
  receipt: boolean;
  saved: PrintTemplate;
  onSave: (t: PrintTemplate) => Promise<void>;
  onReset: () => Promise<PrintTemplate>;
}) {
  const { settings } = useSettings();
  const [draft, setDraft] = useState<PrintTemplate>(saved);
  const [saving, setSaving] = useState(false);
  const [bgRatio, setBgRatio] = useState(0);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [canEdit, setCanEdit] = useState(false);
  const [userEdit, setUserEdit] = useState(true);
  const editable = canEdit || userEdit;

  useEffect(() => {
    void loadPermissions().then((p) => setUserEdit(p.templates)).catch(() => undefined);
  }, []);

  const toggleHidden = (id: string) =>
    set(
      "hiddenSections",
      draft.hiddenSections.includes(id) ? draft.hiddenSections.filter((x) => x !== id) : [...draft.hiddenSections, id],
    );

  useEffect(() => {
    const sync = () => {
      api.admin.status().then(setCanEdit).catch(() => setCanEdit(false));
    };
    sync();
    window.addEventListener("admin:state", sync);
    return () => window.removeEventListener("admin:state", sync);
  }, []);

  useEffect(() => setDraft(saved), [saved]);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(saved), [draft, saved]);
  const set = <K extends keyof PrintTemplate>(k: K, v: PrintTemplate[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const shown: PrintTemplate = receipt ? { ...draft, size: "80x82" } : draft;

  useEffect(() => {
    if (!draft.bg) return setBgRatio(0);
    const im = new Image();
    im.onload = () => setBgRatio(im.naturalWidth / im.naturalHeight);
    im.src = draft.bg;
  }, [draft.bg]);

  const { w, h } = paperMm(shown.size, shown.orient, { w: shown.rcWidth, h: shown.rcHeight });
  const bgWarn = !receipt && draft.bg && bgRatio > 0 && Math.abs(bgRatio / (w / h) - 1) > 0.08;

  const pick = async (f: File, key: "logo" | "bg") => {
    try {
      set(key, key === "logo" ? await readImage(f, 400, 200, "image/png") : await readImage(f, 2000, 2000, "image/jpeg"));
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const doSave = async () => {
    setSaving(true);
    try {
      await onSave(normalizeTemplate(draft));
      toast.success("تم حفظ القالب");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const doReset = async () => {
    try {
      setDraft(await onReset());
      setResetConfirm(false);
      toast.success("أُعيد القالب الافتراضي");
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const keys = receipt ? RECEIPT_KEYS : NORMAL_KEYS;
  const dateText = receipt
    ? formatDateTime(new Date().toISOString(), settings.dateDisplay)
    : formatDate(new Date().toISOString(), settings.dateDisplay);

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="me-auto">
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        <Button variant="outline" onClick={() => setResetConfirm(true)} disabled={!editable}>
          استعادة الافتراضي
        </Button>
        <Button onClick={doSave} disabled={!editable || !dirty || saving}>
          {saving ? "جارٍ الحفظ…" : dirty ? "حفظ القالب" : "محفوظ"}
        </Button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        <SectionCtx.Provider value={{ admin: canEdit, hidden: draft.hiddenSections, toggle: toggleHidden }}>
        <fieldset disabled={!editable} className="contents">
        <Card className="space-y-3 p-3">
          <Group title="المحتوى">
            <div>
              <div className="mb-2 text-sm text-muted-foreground">القالب</div>
              <div className="grid grid-cols-3 gap-2">
                {TEMPLATE_LABELS.filter((t) => keys.includes(t.key)).map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    title={t.hint}
                    onClick={() => set("tpl", t.key)}
                    className={cn(
                      "rounded-md border px-2 py-2 text-xs transition-colors",
                      draft.tpl === t.key ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent",
                    )}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
            <Field label="اسم المطعم / الجهة">
              <Input value={draft.org} maxLength={80} onChange={(e) => set("org", e.target.value)} />
            </Field>
            <Field label="سطر تحت الاسم (اختياري)">
              <Input value={draft.orgLine} maxLength={100} onChange={(e) => set("orgLine", e.target.value)} />
            </Field>
            <div className="space-y-1">
              <span className="text-sm text-muted-foreground">الشعار (اختياري)</span>
              <ImagePicker value={draft.logo} onPick={(f) => pick(f, "logo")} onClear={() => set("logo", "")} />
            </div>
            <Check checked={draft.showDate} onChange={(v) => set("showDate", v)}>
              {receipt ? "إظهار التاريخ والوقت" : "إظهار تاريخ الطباعة"}
            </Check>
            <Field label={receipt ? "نص أسفل الفاتورة (اختياري)" : "نص أسفل التقرير (اختياري)"}>
              <Input value={draft.footer} maxLength={160} onChange={(e) => set("footer", e.target.value)} />
            </Field>
          </Group>

          <Group title="الألوان والخطوط">
            <div>
              <div className="mb-2 text-sm text-muted-foreground">اللون الرئيسي</div>
              <div className="flex items-center gap-2">
                {SWATCHES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={c}
                    onClick={() => set("color", c)}
                    className={cn("size-7 rounded-full border-2", draft.color === c ? "border-foreground" : "border-transparent")}
                    style={{ background: c }}
                  />
                ))}
                <input
                  type="color"
                  value={draft.color}
                  onChange={(e) => set("color", e.target.value)}
                  className="size-7 cursor-pointer rounded border"
                  aria-label="لون مخصص"
                />
              </div>
            </div>
            <div>
              <div className="mb-2 text-sm text-muted-foreground">حجم النص</div>
              <Pills
                value={draft.scale}
                options={SCALES.map((s) => ({ value: s as number, label: SCALE_NAME[s] }))}
                onChange={(v) => set("scale", v)}
              />
            </div>
            <div className="space-y-2">
              <div className="text-sm text-muted-foreground">سمك الخط</div>
              {(["org", "title", "meta", "body"] as const).map((k) => (
                <div key={k} className="flex items-center justify-between gap-2">
                  <span className="text-sm">{WEIGHT_LABELS[k]}</span>
                  <Pills
                    value={draft.weights[k]}
                    options={WEIGHTS.map((v) => ({ value: v as number, label: WEIGHT_NAME[v] }))}
                    onChange={(v) => set("weights", { ...draft.weights, [k]: v as (typeof WEIGHTS)[number] })}
                  />
                </div>
              ))}
            </div>
          </Group>

          <Group title="الورق والهوامش">
            {!receipt && (
              <div className="grid grid-cols-2 gap-2">
                <Field label="حجم الورق">
                  <select
                    className={SELECT_CLS}
                    value={draft.size === "80x82" ? "A4" : draft.size}
                    onChange={(e) => set("size", e.target.value as PaperSize)}
                  >
                    <option value="A4">A4</option>
                    <option value="A5">A5</option>
                  </select>
                </Field>
                <Field label="الاتجاه">
                  <select className={SELECT_CLS} value={draft.orient} onChange={(e) => set("orient", e.target.value as Orient)}>
                    <option value="portrait">طولي</option>
                    <option value="landscape">عرضي</option>
                  </select>
                </Field>
              </div>
            )}
            {receipt && (
              <>
                <Field label="عرض الطابعة">
                  <div className="space-y-2">
                    <Pills
                      value={draft.rcWidth}
                      options={RC_PRESETS.map((v) => ({ value: v, label: `${v} ملم` }))}
                      onChange={(v) => set("rcWidth", v)}
                    />
                    <Input
                      type="number"
                      min={40}
                      max={120}
                      step={0.5}
                      value={draft.rcWidth}
                      onChange={(e) => set("rcWidth", Number(e.target.value))}
                      aria-label="عرض مخصص بالملم"
                    />
                  </div>
                </Field>
                <Field label="طول الفاتورة (مم) للمعاينة">
                  <Input type="number" min={60} max={400} step={1} value={draft.rcHeight} onChange={(e) => set("rcHeight", Number(e.target.value))} />
                </Field>
                <p className="text-xs text-muted-foreground">
                  في الطباعة المباشرة يتحدد الطول تلقائياً حسب محتوى الفاتورة، والحقل أعلاه للمعاينة فقط.
                </p>
              </>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Field label="هامش أعلى (مم)">
                <Input type="number" min={0} max={30} step={0.5} value={draft.mt} onChange={(e) => set("mt", Number(e.target.value))} />
              </Field>
              <Field label="هامش جانبي (مم)">
                <Input type="number" min={0} max={30} step={0.5} value={draft.ms} onChange={(e) => set("ms", Number(e.target.value))} />
              </Field>
            </div>
          </Group>

          {!receipt && (
            <Group title="خيارات إضافية" defaultOpen={false}>
              <div className="space-y-1">
                <span className="text-sm font-semibold">خلفية الورقة (اختيارية)</span>
                <ImagePicker value={draft.bg} onPick={(f) => pick(f, "bg")} onClear={() => set("bg", "")} />
                <p className="text-xs text-muted-foreground">
                  مثل خلفية الشهادات. تُمدّ الصورة لتملأ الورقة، فاختر صورة بنسبة الورق نفسها.
                </p>
                {bgWarn && (
                  <p className="text-xs text-amber-700">
                    تنبيه: نسبة الصورة تختلف عن الورق المختار فستظهر ممطوطة. غيّر اتجاه الورق أو الصورة.
                  </p>
                )}
              </div>
              <Check checked={draft.sign} onChange={(v) => set("sign", v)}>
                إظهار خانات التوقيع
              </Check>
              {draft.sign && (
                <Field label="أسماء الخانات (افصل بينها بفاصلة)">
                  <Input value={draft.signNames} maxLength={120} onChange={(e) => set("signNames", e.target.value)} />
                </Field>
              )}
              <p className="text-xs text-muted-foreground">
                سجل الحركات يُفتح عرضياً تلقائياً لأن جدوله عريض، ويمكن تغيير الاتجاه من نافذة المعاينة.
              </p>
            </Group>
          )}
          {canEdit && (
          <Group title="CSS التصميم" defaultOpen={false}>
            <textarea
              dir="ltr"
              maxLength={4000}
              value={draft.customCss || defaultDesignCss(draft)}
              onChange={(e) => set("customCss", e.target.value)}
              className="min-h-32 w-full rounded-md border bg-background p-2 font-mono text-xs"
            />
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">يُطبَّق داخل الورقة فقط.</p>
              <Button variant="outline" size="sm" onClick={() => set("customCss", "")} disabled={!draft.customCss}>
                إعادة ضبط الكود
              </Button>
            </div>
          </Group>
          )}
        </Card>
        </fieldset>
        </SectionCtx.Provider>

        <div className="min-w-0 space-y-2 rounded-md bg-muted p-4">
          <p className="text-xs text-muted-foreground">
            المقاس الفعلي للورقة: {w.toFixed(0)} × {h.toFixed(0)} ملم
          </p>
          <ScaledPaper>
            <ReportSheet
              template={shown}
              data={receipt ? SAMPLE_RECEIPT : SAMPLE}
              dateText={dateText}
              orient={shown.orient}
            />
          </ScaledPaper>
        </div>
      </div>

      <ConfirmDialog
        open={resetConfirm}
        onOpenChange={setResetConfirm}
        title="تأكيد استعادة القالب"
        description="هل تريد إعادة هذا القالب إلى الإعدادات الافتراضية؟ ستفقد تغييرات القالب الحالية."
        confirmLabel="نعم، استعادة الافتراضي"
        destructive
        onConfirm={() => {
          void doReset();
        }}
      />
    </section>
  );
}

/** بطاقة الطابعة الحرارية: العنوان والقطع والدرج والنسخ، مع طباعة تجريبية. */
function ThermalPrinterCard({ receiptTpl }: { receiptTpl: PrintTemplate }) {
  const [target, setTarget] = useState("");
  const [opts, setOpts] = useState<ThermalOptions>(DEFAULT_THERMAL_OPTIONS);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadThermalTarget().then(setTarget).catch(() => undefined);
    void loadThermalOptions().then(setOpts).catch(() => undefined);
  }, []);

  const changeTarget = (v: string) => {
    setTarget(v);
    void saveThermalTarget(v).catch(() => undefined);
  };
  const changeOpts = (o: ThermalOptions) => {
    setOpts(o);
    void saveThermalOptions(o).catch(() => undefined);
  };

  const testPrint = async () => {
    setBusy(true);
    try {
      await printThermalSheet(SAMPLE_RECEIPT, target, {
        ...opts,
        widthPx: widthDots(receiptTpl.rcWidth),
        header: receiptTpl.org || undefined,
        footer: receiptTpl.footer || undefined,
      });
      toast.success("أُرسلت الفاتورة التجريبية إلى الطابعة");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-4 p-4">
      <div>
        <div className="text-sm font-semibold">الطابعة الحرارية</div>
        <p className="text-xs text-muted-foreground">
          اكتب عنوان الطابعة ثم اطبع فاتورة تجريبية للتأكد من الاتصال. يُحفظ العنوان تلقائياً.
        </p>
      </div>
      <Field label="العنوان">
        <Input
          dir="ltr"
          value={target}
          placeholder="tcp:192.168.1.50  أو  cups:اسم_الطابعة"
          onChange={(e) => changeTarget(e.target.value)}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="قطع الورق بعد الفاتورة">
          <Pills
            value={opts.cut}
            options={[
              { value: "partial" as const, label: "جزئي" },
              { value: "full" as const, label: "كامل" },
              { value: "none" as const, label: "بدون قطع" },
            ]}
            onChange={(v) => changeOpts({ ...opts, cut: v })}
          />
        </Field>
        <Field label="عدد النسخ">
          <Pills
            value={opts.copies}
            options={[1, 2, 3].map((n) => ({ value: n, label: String(n) }))}
            onChange={(v) => changeOpts({ ...opts, copies: v })}
          />
        </Field>
      </div>
      <Check checked={opts.drawer} onChange={(v) => changeOpts({ ...opts, drawer: v })}>
        فتح درج النقود مع كل طباعة (يحتاج الدرج متصلاً بالطابعة)
      </Check>
      <div className="flex justify-end">
        <Button onClick={testPrint} disabled={busy || !target.trim()}>
          طباعة فاتورة تجريبية
        </Button>
      </div>
    </Card>
  );
}

function SwitchLink({ to, label }: { to: "template" | "receiptTemplate"; label: string }) {
  const { goTo } = useAppActions();
  return (
    <Button variant="outline" size="sm" onClick={() => goTo(to)}>
      {label}
    </Button>
  );
}

/** قالب الطباعة العادية (A4 / A5) */
export default function PrintTemplatePage() {
  const { template, loaded, save, reset } = useTemplate();
  const [normalSaved, setNormalSaved] = useState<PrintTemplate>(template);

  useEffect(() => {
    if (loaded) setNormalSaved(template);
  }, [loaded, template]);

  return (
    <div className="space-y-6">
      <style>{SHEET_CSS}</style>
      <div className="flex flex-wrap items-center gap-2">
        <PageHeader title="قالب الطباعة العادية" />
        <div className="me-auto">
          <SwitchLink to="receiptTemplate" label="الانتقال إلى قالب الفواتير ←" />
        </div>
      </div>
      <TemplateSection
        title="الطباعة العادية"
        description="للتقارير والكشوف على ورق A4 أو A5. يُطبَّق عند اختيار «طابعة عادية» في نافذة الطباعة."
        receipt={false}
        saved={normalSaved}
        onSave={async (t) => {
          await save(t);
          setNormalSaved(t);
        }}
        onReset={async () => {
          await reset();
          return DEFAULT_TEMPLATE;
        }}
      />
    </div>
  );
}

/** قالب الفواتير الحرارية 80 ملم، مع إعدادات الطابعة وطباعة تجريبية */
export function ReceiptTemplatePage() {
  const [receiptSaved, setReceiptSaved] = useState<PrintTemplate>(
    normalizeTemplate({ ...DEFAULT_TEMPLATE, ...RECEIPT_DEFAULTS }),
  );

  useEffect(() => {
    void loadReceiptTemplate()
      .then(setReceiptSaved)
      .catch(() => undefined);
  }, []);

  return (
    <div className="space-y-6">
      <style>{SHEET_CSS}</style>
      <div className="flex flex-wrap items-center gap-2">
        <PageHeader title="قالب الفواتير" />
        <div className="me-auto">
          <SwitchLink to="template" label="→ الانتقال إلى قالب الطباعة العادية" />
        </div>
      </div>
      <ThermalPrinterCard receiptTpl={receiptSaved} />
      <TemplateSection
        title="طابعة الفواتير 80 ملم"
        description="للفواتير الحرارية. يُطبَّق عند اختيار «طابعة الفواتير» في نافذة الطباعة، ومنها الطباعة المباشرة."
        receipt
        saved={receiptSaved}
        onSave={async (t) => {
          await saveReceiptTemplate(t);
          setReceiptSaved(t);
        }}
        onReset={async () => {
          const def = normalizeTemplate({ ...DEFAULT_TEMPLATE, ...RECEIPT_DEFAULTS });
          await saveReceiptTemplate(def);
          setReceiptSaved(def);
          return def;
        }}
      />
    </div>
  );
}
