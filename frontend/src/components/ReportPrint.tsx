import { forwardRef, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Image as ImageIcon, Printer, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui";
import { api, errMsg } from "@/lib/api";
import { formatDate, formatDateTime } from "@/lib/shared";
import { loadPrefs, loadReceiptTemplate, loadThermalOptions, loadThermalTarget, saveThermalTarget, savePrefs, type PrintPref } from "@/lib/prefs";
import { DEFAULT_THERMAL_OPTIONS, printThermalSheet, widthDots, type ThermalOptions } from "@/lib/thermal";
import { paperMm, useSettings, useTemplate, type Orient, type PrintTemplate } from "@/lib/context";

/* تنسيق ورقة التقرير. خطوط النظام عمداً (لا Cairo) كي تطابق صورة PNG المولّدة من SVG ما يظهر على الشاشة. */
export const SHEET_CSS = `
.rs-sheet{--accent:#1f2a44;position:relative;background:#fff;color:#111827;direction:rtl;box-sizing:border-box;
  font-family:"Segoe UI",Tahoma,"Noto Sans Arabic","DejaVu Sans",sans-serif;font-size:13px;line-height:1.55;padding:var(--mt,0mm) var(--ms,12mm);
  -webkit-print-color-adjust:exact;print-color-adjust:exact;text-align:start}
.rs-sheet *{box-sizing:border-box}
.rs-grid .rs-table th,.rs-grid .rs-table td{border:1.5px solid #111827}
.rs-bg{position:absolute;top:0;right:0;bottom:0;left:0;z-index:0;background-size:100% 100%;background-position:center;background-repeat:no-repeat}
.rs-page{position:relative;z-index:1;width:100%;border-collapse:collapse}
.rs-page>thead>tr>td,.rs-page>tbody>tr>td,.rs-page>tfoot>tr>td{padding:0;border:0;vertical-align:top}
.rs-sp{height:12mm}
.rs-logo{height:64px;max-width:160px;object-fit:contain}
.rs-org{font-size:20px;font-weight:700;color:var(--accent)}
.rs-orgline{font-size:13px;color:#374151}
.rs-meta{font-size:12px;line-height:1.9;white-space:nowrap}
.rs-rule{border-top:3px double var(--accent);margin-top:10px}
.rs-titlebox{text-align:center;margin:14px 0 12px}
.rs-title{font-size:17px;font-weight:700}
.rs-sub{font-size:12px;color:#374151;margin-top:3px}
.rs-head,.rs-titlebox{break-inside:avoid}
.rs-t-right .rs-head{display:flex;align-items:center;gap:14px}
.rs-t-right .rs-meta{margin-inline-start:auto;text-align:end}
.rs-t-right .rs-title{display:inline-block;padding:0 22px 3px;border-bottom:1px solid #111827}
.rs-t-center .rs-head{display:flex;flex-direction:column;align-items:center;text-align:center;gap:2px}
.rs-t-center .rs-metarow{display:flex;justify-content:space-between;margin-top:8px;font-size:12px}
.rs-t-center .rs-titlebox{border-top:1px solid #111827;border-bottom:1px solid #111827;padding:7px 0}
.rs-t-letter .rs-head{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:12px}
.rs-t-letter .rs-colR,.rs-t-letter .rs-colL{text-align:center}
.rs-t-letter .rs-colL .rs-meta{white-space:normal}
.rs-t-letter .rs-title{display:inline-block;border:1px solid #111827;padding:4px 30px}
.rs-org{font-weight:var(--w-org,700)!important}
.rs-title{font-weight:var(--w-title,700)!important}
.rs-meta{font-weight:var(--w-meta,400)!important}
.rs-sheet td,.rs-sheet th{font-weight:var(--w-body,400)!important}
.rs-t-band .rs-head{background:var(--accent);color:#fff;padding:12px var(--ms,12mm);margin:calc(var(--mt,0mm)*-1) calc(var(--ms,12mm)*-1) 14px;display:flex;align-items:center;gap:12px}
.rs-t-band .rs-org,.rs-t-band .rs-meta,.rs-t-band .rs-orgline{color:#fff}
.rs-t-band .rs-title{color:var(--accent);background:#fff;padding:2px 10px;display:inline-block}
.rs-t-ledger .rs-head{border-bottom:2px solid var(--accent);padding-bottom:6px}
.rs-t-ledger .rs-title{background:#f3f4f6;padding:4px 10px;border-inline-start:4px solid var(--accent);display:inline-block}
.rs-t-ledger th{background:#f3f4f6}
.rs-thermal.rs-t-rcCenter .rs-head{display:flex;flex-direction:column;align-items:center;text-align:center;gap:2px}
.rs-thermal.rs-t-rcCenter .rs-titlebox{border-top:1px dashed #111827;border-bottom:1px dashed #111827;padding:3px 0;text-align:center}
.rs-thermal.rs-t-rcList .rs-head{display:block;text-align:start}
.rs-thermal.rs-t-rcList .rs-titlebox{border-bottom:1px dashed #111827;padding-bottom:2px}
.rs-sec{font-size:14px;font-weight:700;margin:16px 0 6px;color:var(--accent);break-after:avoid}
.rs-empty{font-size:12px;color:#374151;margin:4px 0 8px}
.rs-table{width:100%;border-collapse:collapse;font-size:12.5px}
.rs-table th,.rs-table td{border:1px solid #4b5563;padding:5px 8px;text-align:start}
.rs-table th{background:#ececec;font-weight:700;text-align:center;border-bottom:2px solid var(--accent)}
.rs-table td.n{text-align:center;width:40px}
.rs-table thead{display:table-header-group}
.rs-table tr{break-inside:avoid;page-break-inside:avoid}
.rs-sign{display:flex;justify-content:space-around;gap:24px;margin-top:36px;break-inside:avoid}
.rs-sign .s{flex:1;text-align:center;font-weight:700}
.rs-sign .line{margin:34px 14px 0;border-bottom:1px dotted #111827}
.rs-foot{margin-top:16px;padding-top:6px;border-top:1px solid #9ca3af;font-size:11px;color:#374151;text-align:center}
.rs-sheet.rs-thermal{overflow:hidden;font-size:calc(12.5px*var(--fs,1));line-height:1.3}
.rs-thermal .rs-sp{display:none}
.rs-thermal .rs-logo{height:24px;max-width:62px}
.rs-thermal .rs-org{font-size:calc(19px*var(--fs,1))}
.rs-thermal .rs-orgline{font-size:calc(11px*var(--fs,1))}
.rs-thermal .rs-meta{font-size:calc(12px*var(--fs,1));line-height:1.3}
.rs-thermal .rs-rule{margin-top:3px;border-top:1px dashed #111827}
.rs-thermal th,.rs-thermal td{padding:1px 0;vertical-align:top}
.rs-thermal .rs-titlebox{margin:2px 0}
.rs-thermal .rs-title{font-size:calc(16px*var(--fs,1))}
.rs-thermal .rs-sub{font-size:6.5px;margin-top:0}
.rs-thermal .rs-t-right .rs-head{gap:3px}
.rs-thermal .rs-t-right .rs-title{padding:0 6px 1px}
.rs-thermal .rs-t-center .rs-metarow{margin-top:1px;font-size:6.5px}
.rs-thermal .rs-t-center .rs-titlebox{padding:1px 0}
.rs-thermal .rs-t-letter .rs-head{gap:2px}
.rs-thermal .rs-t-letter .rs-title{padding:1px 6px}
.rs-thermal .rs-sec{font-size:7.5px;margin:2px 0 1px}
.rs-thermal .rs-empty{font-size:6.5px;margin:1px 0}
.rs-thermal .rs-table{font-size:calc(12.5px*var(--fs,1));line-height:1.3;width:100%;border-collapse:collapse}
.rs-thermal .rs-table th,.rs-thermal .rs-table td{padding:4px 3px;border-bottom:1px solid #e5e7eb}
.rs-thermal .rs-table th{font-weight:700;border-bottom:1.5px solid #111827}
.rs-thermal .rs-table td.n{width:22px}
.rs-thermal .rs-sign{margin-top:4px;gap:2px}
.rs-thermal .rs-sign .line{margin:5px 2px 0}
.rs-thermal .rs-foot{margin-top:2px;padding-top:1px;font-size:6.5px}
/* الفاتورة الحرارية بالأبيض والأسود فقط: لا ألوان ولا رمادي (الطابعة تطبع نقطاً سوداء وبيضاء) */
.rs-sheet.rs-thermal *{color:#000!important;background:transparent!important;border-color:#000!important;box-shadow:none!important;text-shadow:none!important;opacity:1!important}
.rs-sheet.rs-thermal .rs-table td{border-bottom:1px solid #000!important}
.rs-sheet.rs-thermal .rs-table th{border-bottom:1.5px solid #000!important}
.rs-sheet.rs-thermal .rs-logo{filter:grayscale(1) contrast(1000%)}
.rs-sheet.rs-thermal{background:#fff!important}
.rs-sum td{padding:5px 4px;font-size:calc(13px*var(--fs,1))}
.rs-sum td:last-child{text-align:left;font-variant-numeric:tabular-nums;font-weight:700}
.rs-sum tr:last-child td{border-top:1.5px solid #111827;font-weight:800;font-size:calc(15px*var(--fs,1))}
.rs-t-rcCenter .rs-sec,.rs-t-rcList .rs-sec{color:#111827}
.rs-t-rcCenter .rs-rule,.rs-t-rcList .rs-rule{border-top:1px dashed #111827}
.rs-t-rcCenter .rs-table th,.rs-t-rcList .rs-table th{background:transparent;border-bottom:1.5px solid #111827}
`;

const PRINT_CSS = `
@media print{
  html,body{height:auto!important;overflow:visible!important;background:none}
  #root,[data-sonner-toaster],.rs-noprint{display:none!important}
  .rs-overlay{position:static!important;display:block!important;background:none!important;overflow:visible!important;inset:auto!important}
  .rs-scroll{overflow:visible!important;padding:0!important;display:block!important}
  .rs-scalebox{width:auto!important;height:auto!important;margin:0!important}
  .rs-scaler{transform:none!important;position:static!important;box-shadow:none!important;margin:0!important;width:auto!important}
  .rs-sheet{min-height:0!important;box-shadow:none!important;margin:0!important;background:transparent!important}
  .rs-bg{display:none!important}
}
`;

function sheetToPngBase64(sheet: HTMLElement): Promise<string> {
  const w = sheet.offsetWidth;
  const h = sheet.offsetHeight;
  const c = sheet.cloneNode(true) as HTMLElement;
  c.style.transform = "none";
  c.style.position = "relative";
  c.style.width = `${w}px`;
  c.style.minHeight = `${h}px`;

  const xml = new XMLSerializer().serializeToString(c);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">` +
    `<foreignObject x="0" y="0" width="${w}" height="${h}">` +
    `<div xmlns="http://www.w3.org/1999/xhtml"><style>${SHEET_CSS}</style>${xml}</div>` +
    `</foreignObject></svg>`;

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(2, 16000 / h);
        const cv = document.createElement("canvas");
        cv.width = Math.round(w * scale);
        cv.height = Math.round(h * scale);
        const ctx = cv.getContext("2d");
        if (!ctx) throw new Error("canvas");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, w, h);
        const url = cv.toDataURL("image/png");
        resolve(url.slice(url.indexOf(",") + 1));
      } catch (e) {
        reject(e);
      }
    };
    img.onerror = () => reject(new Error("svg"));
    img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  });
}

export interface SheetSection {
  heading?: string;
  columns: string[];
  rows: string[][];
  numbered?: boolean;
  emptyText?: string;
}

export interface SheetData {
  title: string;
  subtitle?: string;
  sections: SheetSection[];
  orient?: "portrait" | "landscape";
  /** نوع التقرير، ليُحفظ اختيار التخطيط لكل نوع في قسمه */
  kind?: string;
}

const ph = (cls: string, children?: ReactNode) => <div className={cls}>{children}</div>;

/** ورقة التقرير: ترويسة القالب + جداول البيانات + التوقيعات + التذييل. */
export const ReportSheet = forwardRef<
  HTMLDivElement,
  { template: PrintTemplate; data: SheetData; dateText: string; orient?: "portrait" | "landscape"; grid?: boolean }
>(function ReportSheet({ template: t, data, dateText, orient, grid }, ref) {
  const o = orient ?? t.orient;
  const { w, h } = paperMm(t.size, o, { w: t.rcWidth, h: t.rcHeight });

  const logo = t.logo ? <img className="rs-logo" src={t.logo} alt="" /> : null;
  const org = (
    <div>
      <div className="rs-org">{t.org}</div>
      {t.orgLine && ph("rs-orgline", t.orgLine)}
    </div>
  );
  const date = t.showDate ? dateText : "";
  const meta = date ? <div className="rs-meta">التاريخ: {date}</div> : null;

  let head: ReactNode;
  if (t.tpl === "right") {
    head = (
      <div className="rs-head">
        {logo}
        {org}
        {meta}
      </div>
    );
  } else if (t.tpl === "center") {
    head = (
      <div className="rs-head">
        {logo}
        <div className="rs-org">{t.org}</div>
        {t.orgLine && ph("rs-orgline", t.orgLine)}
      </div>
    );
  } else {
    head = (
      <div className="rs-head">
        <div className="rs-colR">{org}</div>
        {logo ?? <div />}
        <div className="rs-colL">{meta}</div>
      </div>
    );
  }

  const names = t.signNames
    .split(/[،,]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);

  const body = (
    <div>
      {head}
      <div className="rs-rule" />
      {t.tpl === "center" && date && (
        <div className="rs-metarow">
          <div />
          <div>التاريخ: {date}</div>
        </div>
      )}
      <div className="rs-titlebox">
        <div className="rs-title">{data.title}</div>
        {data.subtitle && ph("rs-sub", data.subtitle)}
      </div>

      {data.sections.map((s, si) => {
        const numbered = s.numbered !== false;
        return (
          <div key={si}>
            {s.heading && ph("rs-sec", s.heading)}
            {s.rows.length === 0 ? (
              ph("rs-empty", s.emptyText ?? "لا توجد بيانات")
            ) : (
              <table className={s.columns.length === 2 ? "rs-table rs-sum" : "rs-table"}>
                <thead>
                  <tr>
                    {numbered && <th>م</th>}
                    {s.columns.map((c, i) => (
                      <th key={i}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {s.rows.map((r, ri) => (
                    <tr key={ri}>
                      {numbered && <td className="n">{ri + 1}</td>}
                      {r.map((v, ci) => (
                        <td key={ci}>{v}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        );
      })}

      {t.sign && names.length > 0 && (
        <div className="rs-sign">
          {names.map((n, i) => (
            <div className="s" key={i}>
              <div>{n}</div>
              <div className="line" />
            </div>
          ))}
        </div>
      )}
      {t.footer && ph("rs-foot", t.footer)}
    </div>
  );

  return (
    <div
      ref={ref}
      className={`rs-sheet rs-t-${t.tpl}${t.size === "80x82" ? " rs-thermal" : ""}${grid ? " rs-grid" : ""}${t.customCss.trim() ? " rs-custom" : ""}`}
      style={{
        ...weightVars(t),
        ["--accent" as string]: t.color,
        width: `${w}mm`,
        minHeight: t.size === "80x82" ? undefined : `${h}mm`,
        height: t.size === "80x82" ? `${h}mm` : undefined,
      }}
    >
      {t.customCss.trim() && <style>{scopedCss(t.customCss)}</style>}
      {t.bg && <div className="rs-bg" style={{ backgroundImage: `url("${t.bg}")` }} />}
      <table className="rs-page">
        <thead>
          <tr>
            <td>
              <div className="rs-sp" />
            </td>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>{body}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <td>
              <div className="rs-sp" />
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
});

/** يعرض الورقة مصغّرة لتناسب عرض الحاوية (للمعاينة فقط؛ الطباعة تلغي التصغير). */
export function ScaledPaper({ children }: { children: ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [dim, setDim] = useState({ scale: 1, w: 0, h: 0 });

  useLayoutEffect(() => {
    const measure = () => {
      const el = inner.current;
      const box = wrap.current;
      if (!el || !box) return;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (!w) return;
      const avail = box.clientWidth;
      const scale = Math.min(1, avail / w);
      setDim((d) => (d.scale === scale && d.w === w && d.h === h ? d : { scale, w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (wrap.current) ro.observe(wrap.current);
    if (inner.current) ro.observe(inner.current);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={wrap} className="rs-scalebox w-full" style={{ height: dim.h * dim.scale, direction: "ltr" }}>
      <div
        ref={inner}
        className="rs-scaler"
        style={{
          width: "max-content",
          transform: `scale(${dim.scale})`,
          transformOrigin: "top left",
          margin: "0 auto",
          boxShadow: "0 1px 6px rgba(0,0,0,.25)",
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** معاينة التقرير بقالب الطباعة (طباعة / PDF / حفظ صورة PNG). */
export function PrintPreview({ data, onClose }: { data: SheetData; onClose: () => void }) {
  const { template: normalTemplate } = useTemplate();
  const [receipt, setReceipt] = useState(false);
  const [receiptTpl, setReceiptTpl] = useState<PrintTemplate | null>(null);
  useEffect(() => {
    void loadReceiptTemplate().then(setReceiptTpl).catch(() => undefined);
  }, []);
  // طابعة الفواتير تستخدم قالبها المستقل، والطابعة العادية قالب A4
  const template = receipt && receiptTpl ? receiptTpl : normalTemplate;
  const { settings } = useSettings();
  const [orient, setOrient] = useState<Orient>(
    template.size === "80x82" ? "portrait" : (data.orient ?? template.orient),
  );
  const [busy, setBusy] = useState(false);
  const [thermalTarget, setThermalTarget] = useState("");
  const [thermalOpts, setThermalOpts] = useState<ThermalOptions>(DEFAULT_THERMAL_OPTIONS);
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    void loadThermalTarget().then(setThermalTarget).catch(() => undefined);
    void loadThermalOptions().then(setThermalOpts).catch(() => undefined);
  }, []);

  const printDirect = async () => {
    setBusy(true);
    try {
      await printThermalSheet(data, thermalTarget, {
        ...thermalOpts,
        widthPx: widthDots(template.rcWidth),
        header: template.org || undefined,
        footer: template.footer || undefined,
      });
      toast.success("أُرسلت الفاتورة إلى الطابعة");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  const [pref, setPref] = useState<PrintPref>({ layout: "normal", summary: false, summaryRows: 5 });
  const thermal = template.size === "80x82";
  const effOrient: Orient = !thermal && pref.layout === "landscape" ? "landscape" : orient;
  const shown = pref.summary && thermal ? summarizeSheet(data, pref.summaryRows) : data;

  useEffect(() => {
    void loadPrefs(data.kind ?? "report").then(setPref).catch(() => undefined);
  }, [data.kind]);

  const changePref = (p: PrintPref) => {
    setPref(p);
    void savePrefs(data.kind ?? "report", p).catch(() => undefined);
  };
  const dateText = thermal
    ? formatDateTime(new Date().toISOString(), settings.dateDisplay)
    : formatDate(new Date().toISOString(), settings.dateDisplay);
  const { w, h } = paperMm(template.size, effOrient, { w: template.rcWidth, h: template.rcHeight });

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
      ? `@page{size:${w}mm ${h}mm;margin:0}@media print{html,body{width:${w}mm!important;height:${h}mm!important;min-height:0!important;max-height:${h}mm!important;overflow:hidden!important}.rs-overlay,.rs-scroll,.rs-scalebox,.rs-scaler,.rs-sheet.rs-thermal{width:${w}mm!important;max-width:${w}mm!important;height:${h}mm!important;max-height:${h}mm!important;overflow:hidden!important;page-break-after:avoid!important;break-after:avoid!important}.rs-scroll,.rs-scalebox,.rs-scaler{padding:0!important;margin:0!important}}`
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
          value={receipt ? "receipt" : "normal"}
          onChange={(e) => setReceipt(e.target.value === "receipt")}
          aria-label="جهاز الطباعة"
        >
          <option value="normal">طابعة عادية</option>
          <option value="receipt">طابعة الفواتير 80 ملم</option>
        </select>
        <select
          className="h-9 rounded-md border bg-background px-2 text-sm"
          value={pref.layout}
          onChange={(e) => changePref({ ...pref, layout: e.target.value as PrintPref["layout"] })}
          aria-label="التخطيط"
        >
          <option value="normal">عادي</option>
          <option value="landscape">بالعرض</option>
          <option value="table">الطاولة</option>
        </select>
        {thermal && (
          <Button variant={pref.summary ? "default" : "outline"} onClick={() => changePref({ ...pref, summary: !pref.summary })}>
            ملخص
          </Button>
        )}
        {thermal && pref.summary && (
          <select
            className="h-9 rounded-md border bg-background px-2 text-sm"
            value={pref.summaryRows}
            onChange={(e) => changePref({ ...pref, summaryRows: Number(e.target.value) })}
            aria-label="عدد صفوف الملخص"
          >
            <option value={3}>3 صفوف</option>
            <option value={5}>5 صفوف</option>
            <option value={8}>8 صفوف</option>
          </select>
        )}
        {receipt && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/30 px-2 py-1.5">
            <span className="text-xs font-semibold text-muted-foreground">الطابعة الحرارية</span>
            <input
              dir="ltr"
              className="h-9 w-48 rounded-md border bg-background px-2 text-sm"
              placeholder="tcp:192.168.1.50 أو cups:اسم"
              value={thermalTarget}
              onChange={(e) => {
                setThermalTarget(e.target.value);
                void saveThermalTarget(e.target.value).catch(() => undefined);
              }}
              aria-label="عنوان الطابعة الحرارية"
            />
            <Button onClick={printDirect} disabled={busy}>
              <Printer className="size-4" /> طباعة مباشرة
            </Button>
          </div>
        )}
        <select
          className="h-9 rounded-md border bg-background px-2 text-sm"
          value={effOrient}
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
          <ReportSheet ref={sheetRef} template={template} data={shown} dateText={dateText} orient={effOrient} grid={pref.layout === "table"} />
        </ScaledPaper>
      </div>
    </div>,
    document.body,
  );
}

/** نسخة ملخّصة للطابعة الحرارية: أول 8 صفوف لكل جدول. */
function summarizeSheet(d: SheetData, limit: number): SheetData {
  return {
    ...d,
    sections: d.sections.map((sec) => {
      // جداول الملخص (بند وقيمة) تبقى كاملة، وغيرها تُقصّ مع سطر يبيّن المحذوف
      if (sec.columns.length === 2 || sec.rows.length <= limit) return sec;
      const more = sec.rows.length - limit;
      const note = sec.columns.map((_, i) => (i === 0 ? `… و ${more} أخرى` : ""));
      return { ...sec, rows: [...sec.rows.slice(0, limit), note] };
    }),
  };
}

/** متغيرات سمك الخط للورقة الواحدة، تُطبَّق عبر أنماط CSS. */
function weightVars(t: PrintTemplate): CSSProperties {
  return {
    "--w-org": t.weights.org,
    "--w-title": t.weights.title,
    "--w-meta": t.weights.meta,
    "--w-body": t.weights.body,
    "--mt": `${t.mt}mm`,
    "--ms": `${t.ms}mm`,
    "--fs": t.scale,
  } as CSSProperties;
}

/** يحصر CSS المتقدم داخل الورقة نفسها، ويمنع الاستيراد والروابط الخارجية. */
function scopedCss(css: string): string {
  const clean = css
    .replace(/<\/?style[^>]*>/gi, "")
    .replace(/@import[^;]*;?/gi, "")
    .replace(/url\s*\([^)]*\)/gi, "none");
  return `@scope (.rs-custom) {\n${clean}\n}`;
}
