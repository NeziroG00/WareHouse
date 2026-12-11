import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button, Card, Input } from "@/components/ui";
import { ConfirmDialog, PageHeader } from "@/components/common";
import { ReportSheet, ScaledPaper, SHEET_CSS, type SheetData } from "@/components/ReportPrint";
import { errMsg } from "@/lib/api";
import { cn, formatDate } from "@/lib/shared";
import {
  paperMm,
  SWATCHES,
  TEMPLATE_LABELS,
  useSettings,
  useTemplate,
  type Orient,
  type PaperSize,
  type PrintTemplate,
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

const SELECT_CLS = "h-9 w-full rounded-md border bg-background px-2 text-sm";

export default function PrintTemplatePage() {
  const { template, loaded, save, reset } = useTemplate();
  const { settings } = useSettings();
  const [draft, setDraft] = useState<PrintTemplate>(template);
  const [saving, setSaving] = useState(false);
  const [bgRatio, setBgRatio] = useState(0);
  const [resetConfirm, setResetConfirm] = useState(false);

  // عند انتهاء التحميل من القاعدة نبدأ من القالب المحفوظ
  useEffect(() => {
    if (loaded) setDraft(template);
  }, [loaded, template]);

  const dirty = useMemo(() => JSON.stringify(draft) !== JSON.stringify(template), [draft, template]);
  const set = <K extends keyof PrintTemplate>(k: K, v: PrintTemplate[K]) => setDraft((d) => ({ ...d, [k]: v }));

  useEffect(() => {
    if (!draft.bg) return setBgRatio(0);
    const im = new Image();
    im.onload = () => setBgRatio(im.naturalWidth / im.naturalHeight);
    im.src = draft.bg;
  }, [draft.bg]);

  const { w, h } = paperMm(draft.size, draft.orient);
  const bgWarn = draft.bg && bgRatio > 0 && Math.abs(bgRatio / (w / h) - 1) > 0.08;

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
      await save(draft);
      toast.success("تم حفظ القالب");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setSaving(false);
    }
  };

  const doReset = async () => {
    try {
      await reset();
      setResetConfirm(false);
      toast.success("أُعيد القالب الافتراضي");
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <div>
      <style>{SHEET_CSS}</style>
      <PageHeader title="قالب الطباعة">
        <Button variant="outline" onClick={() => setResetConfirm(true)}>
          استعادة الافتراضي
        </Button>
        <Button onClick={doSave} disabled={!dirty || saving}>
          {saving ? "جارٍ الحفظ…" : dirty ? "حفظ القالب" : "محفوظ"}
        </Button>
      </PageHeader>
      <p className="mb-4 text-sm text-muted-foreground">
        يُطبَّق هذا القالب على كل التقارير عند الضغط على «طباعة / PDF» في صفحات الأصناف والحركات والتقارير.
      </p>

      <div className="grid gap-5 lg:grid-cols-[340px_1fr]">
        <Card className="space-y-4 p-4">
          <div>
            <div className="mb-2 text-sm font-semibold">القالب</div>
            <div className="grid grid-cols-3 gap-2">
              {TEMPLATE_LABELS.map((t) => (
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
            إظهار تاريخ الطباعة
          </Check>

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
          <Field label="نص أسفل التقرير (اختياري)">
            <Input value={draft.footer} maxLength={160} onChange={(e) => set("footer", e.target.value)} />
          </Field>

          <div>
            <div className="mb-2 text-sm font-semibold">اللون الرئيسي</div>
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

          <div className="grid grid-cols-2 gap-2">
            <Field label="حجم الورق">
              <select className={SELECT_CLS} value={draft.size} onChange={(e) => set("size", e.target.value as PaperSize)}>
                <option value="A4">A4</option>
                <option value="A5">A5</option>
                <option value="80x82">حراري 80 × 82 مم</option>
              </select>
            </Field>
            <Field label="الاتجاه">
              <select className={SELECT_CLS} value={draft.orient} onChange={(e) => set("orient", e.target.value as Orient)} disabled={draft.size === "80x82"}>
                <option value="portrait">طولي</option>
                <option value="landscape" disabled={draft.size === "80x82"}>عرضي</option>
              </select>
            </Field>
          </div>
          <p className="text-xs text-muted-foreground">
            سجل الحركات يُفتح عرضياً تلقائياً لأن جدوله عريض، ويمكن تغيير الاتجاه من نافذة المعاينة.
          </p>
        </Card>

        <div className="min-w-0 rounded-md bg-muted p-4">
          <ScaledPaper>
            <ReportSheet
              template={draft}
              data={SAMPLE}
              dateText={formatDate(new Date().toISOString(), settings.dateDisplay)}
            />
          </ScaledPaper>
        </div>
      </div>
      <ConfirmDialog
        open={resetConfirm}
        onOpenChange={setResetConfirm}
        title="تأكيد استعادة قالب الطباعة"
        description="هل تريد إعادة القالب إلى الإعدادات الافتراضية؟ ستفقد تغييرات القالب الحالية."
        confirmLabel="نعم، استعادة الافتراضي"
        destructive
        onConfirm={() => { void doReset(); }}
      />
    </div>
  );
}
