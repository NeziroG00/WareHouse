import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Card, CardContent, CardHeader, CardTitle, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, Input } from "@/components/ui";
import { PageHeader } from "@/components/common";
import { api, errMsg, type SectionRow, type StockLine } from "@/lib/api";

const MODE_LABEL: Record<string, string> = {
  return: "يسمح بالترجيع",
  auto: "ترحيل تلقائي عند الوقت",
};

type Target = { dept: SectionRow; line: StockLine };

/** صفحة الترجيع: ما بقي عند كل قسم، ويمكن إرجاع أي جزء منه إلى المخزن. */
export default function ReturnsPage() {
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [stock, setStock] = useState<Record<number, StockLine[]>>({});
  const [target, setTarget] = useState<Target | null>(null);
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      const cfg = await api.sections.config();
      const relevant = cfg.departments.filter((d) => d.mode === "return" || d.mode === "auto");
      setSections(relevant);
      const entries = await Promise.all(relevant.map(async (d) => [d.id, await api.sections.stock(d.id)] as const));
      setStock(Object.fromEntries(entries));
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const submit = async () => {
    if (!target) return;
    const n = Number(qty);
    if (!Number.isFinite(n) || n <= 0) {
      toast.error("أدخل كمية أكبر من صفر");
      return;
    }
    setBusy(true);
    try {
      await api.sections.ret(target.dept.id, target.line.itemId, n, note);
      toast.success("تم الترجيع إلى المخزن");
      setTarget(null);
      setQty("");
      setNote("");
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="الترجيع" />
      {sections.length === 0 && (
        <p className="text-sm text-muted-foreground">
          لا توجد أقسام تسمح بالترجيع أو الترحيل. حدّد طريقة القسم من الإعدادات ← الأقسام والترجيع.
        </p>
      )}
      {sections.map((d) => {
        const lines = stock[d.id] ?? [];
        return (
          <Card key={d.id}>
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <span>{d.name}</span>
                <span className="text-xs font-normal text-muted-foreground">{MODE_LABEL[d.mode]}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {lines.length === 0 && <div className="text-sm text-muted-foreground">لا يوجد متبقٍّ عند هذا القسم</div>}
              {lines.map((l) => (
                <div key={l.itemId} className="flex items-center justify-between gap-3 border-b py-2 text-sm last:border-0">
                  <span className="font-medium">{l.name}</span>
                  <div className="flex items-center gap-3">
                    <span className="tabular-nums">
                      {l.qty} {l.baseUnit}
                    </span>
                    {d.mode === "return" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setTarget({ dept: d, line: l });
                          setQty(String(l.qty));
                          setNote("");
                        }}
                      >
                        ترجيع
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        );
      })}

      <Dialog open={target !== null} onOpenChange={(o) => !o && setTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>ترجيع إلى المخزن</DialogTitle>
          </DialogHeader>
          {target && (
            <div className="space-y-3 text-sm">
              <div>
                {target.line.name} من <span className="font-semibold">{target.dept.name}</span>، المتبقي {target.line.qty} {target.line.baseUnit}
              </div>
              <label className="block space-y-1">
                <span className="text-muted-foreground">الكمية ({target.line.baseUnit})</span>
                <Input type="number" min={1} max={target.line.qty} value={qty} onChange={(e) => setQty(e.target.value)} />
              </label>
              <label className="block space-y-1">
                <span className="text-muted-foreground">ملاحظة (اختيارية)</span>
                <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="مثال: ربع دجاجة" />
              </label>
            </div>
          )}
          <DialogFooter className="gap-2 sm:justify-start">
            <Button onClick={submit} disabled={busy || !qty}>
              تأكيد الترجيع
            </Button>
            <Button variant="outline" onClick={() => setTarget(null)}>
              إلغاء
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
