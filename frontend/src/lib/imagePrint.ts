import { api } from "@/lib/api";
import { loadThermalTarget } from "@/lib/prefs";
import { buildEscPos, canvasToRaster, THERMAL_WIDTH } from "@/lib/thermal";

/* يرسم الصورة على كانفس بعرض الورق مع الحفاظ على نسبتها، فوق خلفية بيضاء (الشفافية تصبح أبيض). */
export function imageToCanvas(file: File, widthPx = THERMAL_WIDTH): Promise<HTMLCanvasElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const scale = widthPx / img.naturalWidth;
      const canvas = document.createElement("canvas");
      canvas.width = widthPx;
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("تعذّر تجهيز الصورة للطباعة"));
        return;
      }
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("تعذّر فتح الصورة، تأكد من أنها PNG أو JPG أو WEBP"));
    };
    img.src = url;
  });
}

/* يطبع الصورة وحدها بالأبيض والأسود على الطابعة الحرارية المحفوظة، بلا أي نص إضافي. */
export async function printImageFile(file: File): Promise<void> {
  const target = (await loadThermalTarget()).trim();
  if (!target) throw new Error("حدّد عنوان الطابعة الحرارية أولاً");
  const raster = canvasToRaster(await imageToCanvas(file));
  const bytes = buildEscPos(raster, {});
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  await api.thermal.print(target, btoa(bin));
}
