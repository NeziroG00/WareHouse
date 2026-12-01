import { forwardRef, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { PrintTemplate } from "@/lib/template";
import { paperMm } from "@/lib/template";

export interface SheetSection {
  heading?: string;
  columns: string[];
  rows: string[][];
  /** عمود ترقيم «م» في البداية (الافتراضي: نعم) */
  numbered?: boolean;
  emptyText?: string;
}

export interface SheetData {
  title: string;
  subtitle?: string;
  sections: SheetSection[];
  /** اتجاه مقترح لهذا التقرير (يتجاوز اتجاه القالب إن كان أعرض) */
  orient?: "portrait" | "landscape";
}

const ph = (cls: string, children?: ReactNode) => <div className={cls}>{children}</div>;

/** ورقة التقرير: ترويسة القالب + جداول البيانات + التوقيعات + التذييل. */
export const ReportSheet = forwardRef<
  HTMLDivElement,
  { template: PrintTemplate; data: SheetData; dateText: string; orient?: "portrait" | "landscape" }
>(function ReportSheet({ template: t, data, dateText, orient }, ref) {
  const o = orient ?? t.orient;
  const { w, h } = paperMm(t.size, o);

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
              <table className="rs-table">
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
      className={`rs-sheet rs-t-${t.tpl}${t.size === "80x82" ? " rs-thermal" : ""}`}
      style={{
        ["--accent" as string]: t.color,
        width: `${w}mm`,
        minHeight: t.size === "80x82" ? undefined : `${h}mm`,
        height: t.size === "80x82" ? `${h}mm` : undefined,
      }}
    >
      {t.bg && <div className="rs-bg" style={{ backgroundImage: `url("${t.bg}")` }} />}
      {/* جدول تخطيط: صفّا الهامش العلوي والسفلي يتكرران في كل صفحة مطبوعة */}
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
