import { useMemo, useState } from "react";
import { toast } from "sonner";
import { OpenExternal } from "../../bindings/warehouse-app/internal/services/infoservice";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui";
import { DESIGN_HOOKS } from "@/components/CssEditor";

const MAX_QUERY = 5500;

function buildPrompt(desc: string, context: string): string {
  return [
    "أريد CSS لقالب طباعة فواتير في برنامج WareHouse. الكود يعمل داخل الورقة فقط.",
    "",
    "وصف التصميم المطلوب:",
    desc.trim(),
    "",
    "القواعد:",
    "- أعد CSS فقط في كتلة واحدة، بلا شرح طويل.",
    "- استعمل المحددات الموجودة فقط: " + DESIGN_HOOKS.join(" ، "),
    "- لا تستعمل position: fixed ولا @import ولا روابط خارجية.",
    "",
    "معلومات القالب الحالي:",
    context,
  ].join("\n");
}

/* نافذة وصف التصميم: تعرض بالضبط ما سيُرسل، ثم تفتح Google AI مع الطلب والكود. */
export function AiDesignDialog({
  open,
  onOpenChange,
  context,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  context: string;
}) {
  const [desc, setDesc] = useState("");
  const prompt = useMemo(() => buildPrompt(desc, context), [desc, context]);
  const tooLong = prompt.length > MAX_QUERY;

  const send = async () => {
    if (desc.trim().length < 20) {
      toast.error("اكتب وصفاً أدق للتصميم (20 حرفاً على الأقل)");
      return;
    }
    const url = "https://www.google.com/search?udm=50&q=" + encodeURIComponent(prompt.slice(0, MAX_QUERY));
    try {
      await OpenExternal(url);
    } catch {
      window.open(url, "_blank");
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>وصف التصميم بالذكاء الاصطناعي</DialogTitle>
          <DialogDescription>
            صف التصميم بدقة: الألوان، والخطوط، والمسافات، وترتيب الأعمدة. سيُفتح Google AI بالطلب والكود الحالي.
          </DialogDescription>
        </DialogHeader>
        <textarea
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          placeholder="مثال: عناوين بخط عريض وأزرق داكن، جدول بخطوط فاصلة خفيفة، ترويسة في المنتصف…"
          className="min-h-24 w-full rounded-md border bg-background p-2 text-sm"
        />
        <details className="text-xs text-muted-foreground">
          <summary className="cursor-pointer">ما الذي سيُرسل إلى Google؟</summary>
          <textarea
            readOnly
            dir="ltr"
            value={prompt}
            className="mt-2 h-40 w-full rounded-md border bg-muted p-2 font-mono text-[11px]"
          />
          {tooLong && <p className="mt-1 text-amber-700">النص طويل، وسيُقصّ عند الإرسال.</p>}
        </details>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>إلغاء</Button>
          <Button onClick={send}>إكمال وفتح Google AI</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
