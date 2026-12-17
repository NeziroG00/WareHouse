// طباعة الفواتير على الطابعات الحرارية 80 مم: الفاتورة ترسم على الكانفس بخط عربي
// حقيقي (يتكفل المتصفح بالربط والاتجاه)، ثم تُحوَّل إلى أبيض وأسود وتُرسل
// بأمر ESC/POS "GS v 0". طول الفاتورة يتحدد تلقائياً حسب المحتوى.
import type { SheetData } from "@/components/ReportPrint";
import { api } from "@/lib/api";

/** عرض الطابعة 80 مم عند 203 نقطة/بوصة = 576 نقطة (72 بايت لكل سطر). */
export const THERMAL_WIDTH = 576;

/** يحوّل عرض الورق في القالب (مم) إلى عدد النقاط. */
/** عدد النقاط القابلة للطباعة: 8 نقاط لكل ملم (203 dpi) بعد هامش 4 ملم من كل جانب. */
export function widthDots(mm: number): number {
  return Math.round(Math.max(20, mm - 8) * 8);
}

const PAD = 24;
const LINE_GAP = 6;
const FONT = '"Cairo Variable", "Segoe UI", Tahoma, sans-serif';
const FONTS = {
  title: `700 34px ${FONT}`,
  sub: `400 22px ${FONT}`,
  head: `700 26px ${FONT}`,
  th: `700 20px ${FONT}`,
  row: `500 22px ${FONT}`,
  note: `400 20px ${FONT}`,
};

export interface ThermalOptions {
  /** نوع القطع بعد الفاتورة */
  cut: "partial" | "full" | "none";
  /** فتح درج النقود مع كل طباعة */
  drawer: boolean;
  /** عدد النسخ (1 إلى 3) */
  copies: number;
}

export const DEFAULT_THERMAL_OPTIONS: ThermalOptions = { cut: "partial", drawer: false, copies: 1 };

export interface ReceiptOptions {
  /** نوع القطع (افتراضياً جزئي) */
  cut?: ThermalOptions["cut"];
  /** عدد النسخ */
  copies?: number;
  /** عرض الورق بالنقاط (افتراضياً 576 = 80 مم) */
  widthPx?: number;
  /** اسم المطعم أعلى الفاتورة (اختياري) */
  header?: string;
  /** نص أسفل الفاتورة (اختياري) */
  footer?: string;
  /** فتح درج النقود مع الطباعة */
  openDrawer?: boolean;
}

interface TextOp {
  font: string;
  text: string;
  x: number;
  y: number;
  align: CanvasTextAlign;
}
interface RuleOp {
  y: number;
  thick: number;
}

/** يقص النص بعلامة … إن تجاوز العرض المسموح. */
function fit(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
  return `${s}…`;
}

/** يرتّب عناصر الفاتورة ويحسب ارتفاعها، ثم يرسمها على الكانفس بالارتفاع الدقيق. */
export function layoutReceipt(data: SheetData, opts: ReceiptOptions = {}): HTMLCanvasElement {
  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) throw new Error("المتصفح لا يدعم الرسم على الكانفس");

  const W = opts.widthPx ?? THERMAL_WIDTH;
  const inner = W - PAD * 2;
  const texts: TextOp[] = [];
  const rules: RuleOp[] = [];
  let y = PAD;

  const line = (font: string, text: string, align: "center" | "right" | "left", lh: number) => {
    const x = align === "center" ? W / 2 : align === "right" ? W - PAD : PAD;
    texts.push({ font, text, x, y, align });
    y += lh;
  };
  const rule = (thick: number) => {
    rules.push({ y, thick });
    y += thick + LINE_GAP;
  };

  if (opts.header) line(FONTS.title, opts.header, "center", 44);
  line(FONTS.title, data.title, "center", 44);
  if (data.subtitle) line(FONTS.sub, data.subtitle, "center", 30);
  rule(2);

  data.sections.forEach((sec, si) => {
    if (si > 0) y += 10;
    if (sec.heading) {
      line(FONTS.head, sec.heading, "right", 36);
      rule(1);
    }
    const cols = Math.max(1, sec.columns.length);
    const cw = inner / cols;

    // رأس الجدول (العمود الأول على اليمين، كما في العربية)
    if (sec.columns.length > 0) {
      sec.columns.forEach((c, i) => {
        measure.font = FONTS.th;
        texts.push({
          font: FONTS.th,
          text: fit(measure, c, cw - 8),
          x: W - PAD - i * cw - 4,
          y,
          align: "right",
        });
      });
      y += 30;
      rule(1);
    }

    if (sec.rows.length === 0) {
      line(FONTS.note, sec.emptyText ?? "لا توجد بيانات", "center", 34);
    }
    sec.rows.forEach((row, ri) => {
      row.forEach((cell, i) => {
        const txt = sec.numbered && i === 0 ? `${ri + 1}. ${cell}` : cell;
        measure.font = FONTS.row;
        texts.push({
          font: FONTS.row,
          text: fit(measure, txt, cw - 8),
          x: W - PAD - i * cw - 4,
          y,
          align: "right",
        });
      });
      y += 34;
      rule(1);
    });
  });

  if (opts.footer) {
    y += 6;
    rule(2);
    line(FONTS.note, opts.footer, "center", 30);
  }

  const H = y + PAD;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("المتصفح لا يدعم الرسم على الكانفس");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#000000";
  ctx.textBaseline = "top";
  for (const t of texts) {
    ctx.font = t.font;
    ctx.textAlign = t.align;
    ctx.fillText(t.text, t.x, t.y);
  }
  for (const r of rules) {
    ctx.fillRect(PAD, r.y, inner, r.thick);
  }
  return canvas;
}

export interface Raster {
  widthBytes: number;
  height: number;
  bits: Uint8Array;
}

/** يحوّل الكانفس إلى نقاط أبيض وأسود: 1 = أسود. */
export function canvasToRaster(canvas: HTMLCanvasElement): Raster {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("تعذّر قراءة الكانفس");
  const w = canvas.width;
  const h = canvas.height;
  const px = ctx.getImageData(0, 0, w, h).data;
  const widthBytes = Math.ceil(w / 8);
  const bits = new Uint8Array(widthBytes * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      if (lum < 150) bits[y * widthBytes + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return { widthBytes, height: h, bits };
}

/** يبني تسلسل ESC/POS: تهيئة، صورة (على دفعات)، درج اختياري، تغذية، قطع جزئي. */
export function buildEscPos(r: Raster, opts: ReceiptOptions = {}): Uint8Array {
  const cut = opts.cut ?? "partial";
  const out: number[] = [];
  out.push(0x1b, 0x40); // ESC @ تهيئة
  const CHUNK = 256; // صفوف لكل أمر GS v 0
  for (let y0 = 0; y0 < r.height; y0 += CHUNK) {
    const rows = Math.min(CHUNK, r.height - y0);
    out.push(0x1d, 0x76, 0x30, 0x00, r.widthBytes & 0xff, r.widthBytes >> 8, rows & 0xff, rows >> 8);
    const start = y0 * r.widthBytes;
    for (let i = start; i < start + rows * r.widthBytes; i++) out.push(r.bits[i]);
  }
  if (opts.openDrawer) out.push(0x1b, 0x70, 0x00, 0x19, 0xfa); // ESC p 0 25 250
  out.push(0x1b, 0x64, 0x04); // ESC d 4 تغذية 4 أسطر
  if (cut === "partial") out.push(0x1d, 0x56, 0x42, 0x03); // GS V 66 3 تغذية ثم قطع جزئي
  else if (cut === "full") out.push(0x1d, 0x56, 0x00); // GS V 0 قطع كامل
  return Uint8Array.from(out);
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

/** يطبع الفاتورة مباشرة على الطابعة الحرارية. target مثل tcp:192.168.1.50 أو cups:اسم */
export async function printThermalSheet(data: SheetData, target: string, opts: ReceiptOptions = {}): Promise<void> {
  const t = target.trim();
  if (!t) throw new Error("حدّد عنوان الطابعة الحرارية أولاً");
  try {
    await document.fonts.load(FONTS.title);
    await document.fonts.load(FONTS.row);
  } catch {
    // نكمل بالخط الاحتياطي إن تعذّر تحميل Cairo
  }
  const raster = canvasToRaster(layoutReceipt(data, opts));
  const one = buildEscPos(raster, opts);
  const copies = Math.min(3, Math.max(1, opts.copies ?? 1));
  const all = new Uint8Array(one.length * copies);
  for (let i = 0; i < copies; i++) all.set(one, i * one.length);
  await api.thermal.print(t, toBase64(all));
}
