import { useEffect, useRef } from "react";
import { toast } from "sonner";
import { errMsg } from "@/lib/api";
import { printImageFile } from "@/lib/imagePrint";

const CHORD_MS = 1500;

/* الاختصار Ctrl+I ثم M خلال ثانية ونصف يفتح نافذة اختيار صورة، ثم تُطبع وحدها بالأبيض والأسود. */
export function ImagePrintShortcut() {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let armedAt = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.altKey && !e.shiftKey && e.code === "KeyI") {
        armedAt = Date.now();
        return;
      }
      if (armedAt && Date.now() - armedAt < CHORD_MS && e.code === "KeyM" && !e.ctrlKey && !e.altKey) {
        armedAt = 0;
        e.preventDefault();
        inputRef.current?.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const onPick = async (file: File | undefined) => {
    if (!file) return;
    try {
      await printImageFile(file);
      toast.success("تمت طباعة الصورة");
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <input
      ref={inputRef}
      type="file"
      accept="image/png,image/jpeg,image/webp"
      className="hidden"
      onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        void onPick(f);
      }}
    />
  );
}
