import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Image as ImageIcon, Printer, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, errMsg } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import { useSettings } from "@/lib/settings";
import { paperMm, useTemplate, type Orient } from "@/lib/template";
import { ReportSheet, ScaledPaper, type SheetData } from "./ReportSheet";
import { sheetToPngBase64 } from "./exportPng";
import { PRINT_CSS, SHEET_CSS } from "./sheetCss";


/**
 * معاينة التقرير بقالب الطباعة. «طباعة» تفتح نافذة الطباعة (ومنها «حفظ PDF»)،
 * و«حفظ صورة» ترسل PNG إلى Go لتُحفظ عبر نافذة حفظ حقيقية.
 */
export function PrintPreview({ data, onClose }: { data: SheetData; onClose: () => void }) {
  const { template } = useTemplate();
  const { settings } = useSettings();
  const [orient, setOrient] = useState<Orient>(
    template.size === "80x82" ? "portrait" : (data.orient ?? template.orient),
  );
  const [busy, setBusy] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const dateText = formatDate(new Date().toISOString(), settings.dateDisplay);
  const { w, h } = paperMm(template.size, orient);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const savePng = async () => {
    if (!sheetRef.current) return;
    setBusy(true);
    try {
      const b64 = await sheetToPngBase64(sheetRef.current);
      const path = await api.exports.savePng(`${data.title}-${new Date().toISOString().slice(0, 10)}`, b64);
      if (path) toast.success("تم حفظ الصورة");
    } catch (e) {
      toast.error(e instanceof Error && e.message === "svg" ? "تعذّر إنشاء الصورة. جرّب الطباعة / PDF." : errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const page =
    (template.size === "80x82"
      ? `@page{size:${w}mm ${h}mm;margin:0}@media print{html,body{width:${w}mm!important;height:${h}mm!important;min-height:0!important;max-height:${h}mm!important;overflow:hidden!important}.rs-overlay,.rs-scroll,.rs-scalebox,.rs-scaler,.rs-sheet.rs-thermal{width:${w}mm!important;max-width:${w}mm!important;height:${h}mm!important;max-height:${h}mm!important;overflow:hidden!important;page-break-after:avoid!important;break-after:avoid!important}}`
      : `@page{size:${template.size} ${orient};margin:0}`) +
    (template.bg
      ? `@media print{html{background-image:url("${template.bg}");background-size:${w}mm ${h}mm;background-repeat:repeat;background-position:top right}}`
      : "");

  return createPortal(
    <div role="dialog" aria-label="معاينة الطباعة" dir="rtl" className="rs-overlay fixed inset-0 z-[100] flex flex-col bg-muted">
      <style>{SHEET_CSS + PRINT_CSS + page}</style>
      <div className="rs-noprint flex flex-wrap items-center gap-2 border-b bg-background px-4 py-2">
        <div className="me-auto font-semibold">معاينة الطباعة</div>
        <select
          className="h-9 rounded-md border bg-background px-2 text-sm"
          value={orient}
          onChange={(e) => setOrient(e.target.value as Orient)}
          aria-label="اتجاه الورق"
        >
          <option value="portrait">طولي</option>
          <option value="landscape">عرضي</option>
        </select>
        <Button variant="outline" onClick={savePng} disabled={busy}>
          <ImageIcon className="size-4" />
          حفظ صورة PNG
        </Button>
        <Button onClick={() => window.print()}>
          <Printer className="size-4" />
          طباعة / PDF
        </Button>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="إغلاق">
          <X className="size-4" />
        </Button>
      </div>
      <div className="rs-scroll flex-1 overflow-auto p-6">
        <ScaledPaper>
          <ReportSheet ref={sheetRef} template={template} data={data} dateText={dateText} orient={orient} />
        </ScaledPaper>
      </div>
    </div>,
    document.body,
  );
}
