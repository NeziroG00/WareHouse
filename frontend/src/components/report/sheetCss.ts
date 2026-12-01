/* تنسيق ورقة التقرير. خطوط النظام عمداً (لا Cairo) كي تطابق صورة PNG المولّدة من SVG ما يظهر على الشاشة. */
export const SHEET_CSS = `
.rs-sheet{--accent:#1f2a44;position:relative;background:#fff;color:#111827;direction:rtl;box-sizing:border-box;
  font-family:"Segoe UI",Tahoma,"Noto Sans Arabic","DejaVu Sans",sans-serif;font-size:13px;line-height:1.55;padding:0 12mm;
  -webkit-print-color-adjust:exact;print-color-adjust:exact;text-align:start}
.rs-sheet *{box-sizing:border-box}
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
.rs-sheet.rs-thermal{overflow:hidden;padding:0 1mm;font-size:7.5px;line-height:1.16}
.rs-thermal .rs-sp{display:none}
.rs-thermal .rs-logo{height:24px;max-width:62px}
.rs-thermal .rs-org{font-size:10px}
.rs-thermal .rs-orgline{font-size:6.5px}
.rs-thermal .rs-meta{font-size:6.5px;line-height:1.25}
.rs-thermal .rs-rule{margin-top:2px;border-top-width:1px}
.rs-thermal .rs-titlebox{margin:2px 0}
.rs-thermal .rs-title{font-size:9px}
.rs-thermal .rs-sub{font-size:6.5px;margin-top:0}
.rs-thermal .rs-t-right .rs-head{gap:3px}
.rs-thermal .rs-t-right .rs-title{padding:0 6px 1px}
.rs-thermal .rs-t-center .rs-metarow{margin-top:1px;font-size:6.5px}
.rs-thermal .rs-t-center .rs-titlebox{padding:1px 0}
.rs-thermal .rs-t-letter .rs-head{gap:2px}
.rs-thermal .rs-t-letter .rs-title{padding:1px 6px}
.rs-thermal .rs-sec{font-size:7.5px;margin:2px 0 1px}
.rs-thermal .rs-empty{font-size:6.5px;margin:1px 0}
.rs-thermal .rs-table{font-size:6.5px;line-height:1.08}
.rs-thermal .rs-table th,.rs-thermal .rs-table td{padding:1px 1.5px}
.rs-thermal .rs-table td.n{width:14px}
.rs-thermal .rs-sign{margin-top:4px;gap:2px}
.rs-thermal .rs-sign .line{margin:5px 2px 0}
.rs-thermal .rs-foot{margin-top:2px;padding-top:1px;font-size:6.5px}
`;

/* عند الطباعة: نخفي التطبيق كله ونترك الورقة وحدها بلا تصغير، وتتكرر الخلفية والهوامش في كل صفحة */
export const PRINT_CSS = `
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
