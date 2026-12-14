import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, Card, Input } from "@/components/ui";
import { ConfirmDialog, PageHeader } from "@/components/common";
import { ReportSheet, ScaledPaper, SHEET_CSS, type SheetData } from "@/components/ReportPrint";
import {
  DEFAULT_TEMPLATE,
  normalizeTemplate,
  paperMm,
  SWATCHES,
  useTemplate,
  WEIGHTS,
  WEIGHT_LABELS,
  WEIGHT_NAME,
  type PaperSize,
  type PrintTemplate,
  type TplKind,
  type Weight,
} from "@/lib/context";
import { errMsg } from "@/lib/api";
import { loadReceiptTemplate, saveReceiptTemplate } from "@/lib/prefs";
import { cn, formatDate } from "@/lib/shared";

const NORMAL_KEYS: TplKind[] = ["right", "center", "letter", "band", "ledger"];
const RECEIPT_KEYS: TplKind[] = ["rcCenter", "rcList"];
const MAX_IMAGE = 400 * 1024;

const SAMPLE: SheetData = {
  title: "تقرير المخزون",
  subtitle: "الفترة: الشهر الحالي",
  sections: [
    {
      columns: ["الصنف", "الوحدة", "الكمية"],
      rows: [
        ["زيت طبخ", "لتر", "24"],
        ["دقيق", "كغ", "60"],
        ["بيض", "بيضة", "90"],
      ],
    },
  ],
};

function readImage(file: File, onDone: (dataUrl: string) => void) {
  if (file.size > MAX_IMAGE) {
    toast.error("الصورة كبيرة، اختر صورة أصغر من 400 كيلوبايت");
    return;
  }
  const reader = new FileReader();
  reader.onload = () => onDone(String(reader.result));
  reader.readAsDataURL(file);
}

function Section({ title, hint, children }: { title: string; hint: string; children: ReactNode }) {
  return (
    <Card className="space-y-4 p-4">
      <div>
        <div className="text-base font-semibold">{title}</div>
        <div className="text-xs text-muted-foreground">{hint}</div>
      </div>
      {children}
    </Card>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function Choice<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-md border px-3 py-1.5 text-xs transition-colors",
            value === o.value ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** محرر قالب واحد. نفس الحقول تقريباً للنوعين، مع خيارات الورق للطباعة العادية فقط. */
function Editor({
  value,
  onChange,
  receipt,
  keys,
}: {
  value: PrintTemplate;
  onChange: (t: PrintTemplate) => void;
  receipt: boolean;
  keys: TplKind[];
}) {
  const set = <K extends keyof PrintTemplate>(k: K, v: PrintTemplate[K]) => onChange({ ...value, [k]: v });
  const designs = keys.map((k) => ({ value: k, label: labelOf(k) }));
  const sheetTemplate: PrintTemplate = receipt ? { ...value, size: "80x82" } : value;
  const { w, h } = paperMm(sheetTemplate.size, sheetTemplate.orient);

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="space-y-4">
        <Field label="التصميم">
          <Choice value={value.tpl} options={designs} onChange={(v) => set("tpl", v)} />
        </Field>

        <Field label="اللون الرئيسي">
          <div className="flex flex-wrap items-center gap-2">
            {SWATCHES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={c}
                onClick={() => set("color", c)}
                className={cn("size-7 rounded-full border-2", value.color === c ? "border-foreground" : "border-transparent")}
                style={{ background: c }}
              />
            ))}
            <input type="color" value={value.color} onChange={(e) => set("color", e.target.value)} className="h-7 w-10" />
          </div>
        </Field>

        {!receipt && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="حجم الورق">
              <Choice<PaperSize>
                value={value.size === "80x82" ? "A4" : value.size}
                options={[
                  { value: "A4", label: "A4" },
                  { value: "A5", label: "A5" },
                ]}
                onChange={(v) => set("size", v)}
              />
            </Field>
            <Field label="الاتجاه">
              <Choice
                value={value.orient}
                options={[
                  { value: "portrait", label: "طولي" },
                  { value: "landscape", label: "عرضي" },
                ]}
                onChange={(v) => set("orient", v)}
              />
            </Field>
          </div>
        )}

        <Field label="اسم المؤسسة">
          <Input value={value.org} onChange={(e) => set("org", e.target.value.slice(0, 80))} />
        </Field>
        <Field label="سطر تحت الاسم (اختياري)">
          <Input value={value.orgLine} onChange={(e) => set("orgLine", e.target.value.slice(0, 100))} />
        </Field>

        <div className="flex flex-wrap items-center gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={value.showDate} onChange={(e) => set("showDate", e.target.checked)} />
            إظهار التاريخ
          </label>
          {!receipt && (
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={value.sign} onChange={(e) => set("sign", e.target.checked)} />
              خانة توقيع
            </label>
          )}
        </div>
        {!receipt && value.sign && (
          <Field label="أسماء التوقيع">
            <Input value={value.signNames} onChange={(e) => set("signNames", e.target.value.slice(0, 120))} />
          </Field>
        )}
        <Field label="نص أسفل الصفحة (اختياري)">
          <Input value={value.footer} onChange={(e) => set("footer", e.target.value.slice(0, 160))} />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="الشعار">
            <div className="flex items-center gap-2">
              <input
                type="file"
                accept="image/*"
                className="text-xs"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) readImage(f, (u) => set("logo", u));
                }}
              />
              {value.logo && (
                <Button variant="ghost" size="sm" onClick={() => set("logo", "")}>
                  حذف
                </Button>
              )}
            </div>
          </Field>
          {!receipt && (
            <Field label="خلفية الصفحة">
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  accept="image/*"
                  className="text-xs"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) readImage(f, (u) => set("bg", u));
                  }}
                />
                {value.bg && (
                  <Button variant="ghost" size="sm" onClick={() => set("bg", "")}>
                    حذف
                  </Button>
                )}
              </div>
            </Field>
          )}
        </div>

        <div className="space-y-2">
          <div className="text-sm font-semibold">سمك الخط</div>
          <div className="grid grid-cols-2 gap-2">
            {(["org", "title", "meta", "body"] as const).map((k) => (
              <Field key={k} label={WEIGHT_LABELS[k]}>
                <Choice<Weight>
                  value={value.weights[k]}
                  options={WEIGHTS.map((w) => ({ value: w, label: WEIGHT_NAME[w] }))}
                  onChange={(v) => set("weights", { ...value.weights, [k]: v })}
                />
              </Field>
            ))}
          </div>
        </div>
      </div>

      <div className="min-w-0 rounded-md bg-muted p-4">
        <div className="mb-2 text-xs text-muted-foreground">
          معاينة {receipt ? "طابعة الفواتير 80 ملم" : `${sheetTemplate.size} ${sheetTemplate.orient === "landscape" ? "عرضي" : "طولي"}`} ({Math.round(w)}×{Math.round(h)} ملم)
        </div>
        <ScaledPaper>
          <ReportSheet
            template={sheetTemplate}
            data={SAMPLE}
            dateText={formatDate(new Date().toISOString(), "gregorian")}
            orient={sheetTemplate.orient}
          />
        </ScaledPaper>
      </div>
    </div>
  );
}

function labelOf(k: TplKind): string {
  const map: Record<TplKind, string> = {
    right: "شعار يمين",
    center: "شعار وسط",
    letter: "ترويسة رسمية",
    band: "شريط ملون",
    ledger: "دفتري",
    rcCenter: "فاتورة وسط",
    rcList: "فاتورة قائمة",
  };
  return map[k];
}

export default function PrintTemplatePage() {
  const { template: saved, save, reset, loaded } = useTemplate();
  const [normal, setNormal] = useState<PrintTemplate>(DEFAULT_TEMPLATE);
  const [receipt, setReceipt] = useState<PrintTemplate>(normalizeTemplate({ ...DEFAULT_TEMPLATE, tpl: "rcCenter", size: "80x82" }));
  const [resetNormal, setResetNormal] = useState(false);
  const [resetReceipt, setResetReceipt] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (loaded) setNormal(saved);
  }, [loaded, saved]);

  useEffect(() => {
    void loadReceiptTemplate()
      .then(setReceipt)
      .catch(() => undefined);
  }, []);

  const saveNormal = async () => {
    setBusy(true);
    try {
      await save(normal);
      toast.success("تم حفظ قالب الطباعة العادية");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const saveReceiptTpl = async () => {
    setBusy(true);
    try {
      await saveReceiptTemplate(receipt);
      toast.success("تم حفظ قالب طابعة الفواتير");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <PageHeader title="قالب الطباعة" />

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">الطباعة العادية</h2>
          <p className="text-xs text-muted-foreground">للتقارير والكشوف على ورق A4 أو A5.</p>
        </div>
        <Section title="القالب العادي" hint="يُستخدم عند اختيار «طابعة عادية» في نافذة الطباعة.">
          <Editor value={normal} onChange={setNormal} receipt={false} keys={NORMAL_KEYS} />
          <div className="flex flex-wrap gap-2">
            <Button onClick={saveNormal} disabled={busy}>
              حفظ القالب العادي
            </Button>
            <Button variant="outline" onClick={() => setResetNormal(true)} disabled={busy}>
              استعادة الافتراضي
            </Button>
          </div>
        </Section>
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-lg font-semibold">طابعة الفواتير</h2>
          <p className="text-xs text-muted-foreground">للفواتير الحرارية 80 ملم، ويُحفظ قالبها منفصلاً عن قالب A4.</p>
        </div>
        <Section title="قالب الفواتير" hint="يُستخدم عند اختيار «طابعة الفواتير 80 ملم» في نافذة الطباعة.">
          <Editor value={receipt} onChange={setReceipt} receipt keys={RECEIPT_KEYS} />
          <div className="flex flex-wrap gap-2">
            <Button onClick={saveReceiptTpl} disabled={busy}>
              حفظ قالب الفواتير
            </Button>
            <Button variant="outline" onClick={() => setResetReceipt(true)} disabled={busy}>
              استعادة الافتراضي
            </Button>
          </div>
        </Section>
      </section>

      <ConfirmDialog
        open={resetNormal}
        onOpenChange={setResetNormal}
        title="استعادة قالب الطباعة العادية"
        description="سيُستبدل القالب الحالي بالافتراضي. هل تريد المتابعة؟"
        confirmLabel="استعادة"
        busy={busy}
        onConfirm={async () => {
          setBusy(true);
          try {
            await reset();
            setNormal(DEFAULT_TEMPLATE);
            setResetNormal(false);
          } catch (e) {
            toast.error(errMsg(e));
          } finally {
            setBusy(false);
          }
        }}
      />
      <ConfirmDialog
        open={resetReceipt}
        onOpenChange={setResetReceipt}
        title="استعادة قالب الفواتير"
        description="سيُستبدل قالب الفواتير بالافتراضي. هل تريد المتابعة؟"
        confirmLabel="استعادة"
        busy={busy}
        onConfirm={async () => {
          const def = normalizeTemplate({ ...DEFAULT_TEMPLATE, tpl: "rcCenter", size: "80x82" });
          setBusy(true);
          try {
            await saveReceiptTemplate(def);
            setReceipt(def);
            setResetReceipt(false);
          } catch (e) {
            toast.error(errMsg(e));
          } finally {
            setBusy(false);
          }
        }}
      />
      <style>{SHEET_CSS}</style>
    </div>
  );
}
