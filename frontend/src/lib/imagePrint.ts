/* يطبع الصورة بالأبيض والأسود عبر نافذة الطباعة العادية، دون أي طابعة حرارية.
   تُعرض الصورة داخل إطار مخفي بحجم الصفحة، ثم تُفتح نافذة الطباعة لها وحدها. */
export function printImageFile(file: File): Promise<void> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("تعذّر قراءة الصورة"));
    reader.onload = () => {
      const frame = document.createElement("iframe");
      frame.style.position = "fixed";
      frame.style.right = "0";
      frame.style.bottom = "0";
      frame.style.width = "0";
      frame.style.height = "0";
      frame.style.border = "0";
      document.body.appendChild(frame);
      const doc = frame.contentDocument;
      if (!doc) {
        frame.remove();
        reject(new Error("تعذّر تجهيز الطباعة"));
        return;
      }
      doc.open();
      doc.write(`<!DOCTYPE html><html dir="rtl"><head><meta charset="UTF-8"><style>
        @page { margin: 8mm; }
        html, body { margin: 0; padding: 0; background: #fff; }
        img { display: block; max-width: 100%; max-height: 277mm; margin: 0 auto;
              filter: grayscale(1) contrast(1.2); }
      </style></head><body><img src="${reader.result}" /></body></html>`);
      doc.close();
      const img = doc.querySelector("img");
      const start = () => {
        const win = frame.contentWindow;
        if (!win) {
          frame.remove();
          reject(new Error("تعذّر فتح الطباعة"));
          return;
        }
        win.onafterprint = () => {
          frame.remove();
          resolve();
        };
        win.focus();
        win.print();
        // إزالة احتياطية إن لم يصل حدث الانتهاء
        setTimeout(() => frame.isConnected && frame.remove(), 60000);
        resolve();
      };
      if (img && !img.complete) img.onload = start;
      else start();
    };
    reader.readAsDataURL(file);
  });
}
