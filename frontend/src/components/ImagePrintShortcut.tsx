import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { errMsg } from "@/lib/api";
import { printImageFile } from "@/lib/imagePrint";

/* الاختصار Ctrl+Shift+P يفتح اختيار صورة، ثم تُطبع بالأبيض والأسود. */
export function ImagePrintShortcut() {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && !e.altKey && e.code === "KeyP") {
        e.preventDefault();
        inputRef.current?.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <input
      ref={inputRef}
      type="file"
      accept="image/png,image/jpeg,image/webp"
      className="hidden"
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        printImageFile(f).catch((err) => toast.error(errMsg(err)));
      }}
    />
  );
}
