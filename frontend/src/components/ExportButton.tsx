import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { errMsg } from "@/lib/api";

/** زر تصدير إلى Excel (CSV): يفتح نافذة الحفظ ويعرض مسار الملف عند النجاح. */
export function ExportButton({ run, label = "تصدير إلى Excel" }: { run: () => Promise<string>; label?: string }) {
  const [busy, setBusy] = useState(false);

  const click = async () => {
    setBusy(true);
    try {
      const path = await run();
      if (path) toast.success(`تم التصدير إلى: ${path}`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button variant="outline" onClick={click} disabled={busy}>
      <Download className="size-4" />
      {busy ? "جارٍ التصدير…" : label}
    </Button>
  );
}
