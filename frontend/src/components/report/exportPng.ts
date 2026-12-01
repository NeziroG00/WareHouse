import { SHEET_CSS } from "./sheetCss";

/**
 * يحوّل ورقة التقرير إلى PNG بلا مكتبات: الورقة → SVG فيه HTML → canvas.
 * يعيد الصورة كنص base64 (بدون ترويسة data:) لتُرسل إلى Go وتُحفظ عبر نافذة «حفظ باسم».
 */
export function sheetToPngBase64(sheet: HTMLElement): Promise<string> {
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
