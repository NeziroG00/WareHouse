import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button, Card, CardContent, CardHeader, CardTitle, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, Input } from "@/components/ui";
import { DateText, PageHeader } from "@/components/common";
import { api, errMsg, type PostPreviewRow, type ReturnRow, type SectionItemFlag, type SectionRow, type StockLine } from "@/lib/api";
import { cn } from "@/lib/shared";

type Tab = "box" | "sections" | "items" | "history";

const TABS: { key: Tab; label: string }[] = [
  { key: "box", label: "صندوق الترجيع" },
  { key: "sections", label: "الأقسام" },
  { key: "items", label: "الأصناف" },
  { key: "history", label: "السجل" },
];

const MODES = [
  { value: "none", label: "استهلاك مباشر", hint: "كل صرف يُحسب استهلاكاً فوراً، ولا يُتتبَّع منه شيء." },
  { value: "return", label: "يسمح بالترجيع", hint: "يبقى المتبقي عند القسم، ويمكن إرجاع جزء منه إلى المخزن." },
  { value: "auto", label: "ترحيل تلقائي", hint: "يُرحَّل المتبقي كاستهلاك عند الوقت المحدد كل يوم." },
];

/** صفحة الترجيع: صندوق المتبقي، وإعدادات الأقسام والأصناف، والسجل. */
export default function ReturnsPage() {
  const [tab, setTab] = useState<Tab>("box");
  const [sections, setSections] = useState<SectionRow[]>([]);
  const [items, setItems] = useState<SectionItemFlag[]>([]);
  const [postTime, setPostTime] = useState("23:30");
  const [stock, setStock] = useState<Record<number, StockLine[]>>({});
  const [history, setHistory] = useState<ReturnRow[]>([]);
  const [search, setSearch] = useState("");
  const [target, setTarget] = useState<{ dept: SectionRow; line: StockLine } | null>(null);
  const [qty, setQty] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [postOpen, setPostOpen] = useState(false);
  const [preview, setPreview] = useState<PostPreviewRow[]>([]);
  const [posting, setPosting] = useState(false);

  const load = async () => {
    try {
      const cfg = await api.sections.config();
      setSections(cfg.departments);
      setItems(cfg.items);
      setPostTime(cfg.postTime);
      const relevant = cfg.departments.filter((d) => d.mode !== "none");
      const entries = await Promise.all(relevant.map(async (d) => [d.id, await api.sections.stock(d.id)] as const));
      setStock(Object.fromEntries(entries));
      setHistory(await api.sections.returnHistory(100));
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((i) => !q || i.name.toLowerCase().includes(q));
  }, [items, search]);

  const submit = async () => {
    if (!target) return;
    const n = Number(qty);
    if (!Number.isInteger(n) || n <= 0) {
      toast.error("الكمية يجب أن تكون عدداً صحيحاً بالوحدة الأساسية (مثلاً 250 غراماً لربع كيلو)");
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

  const setMode = async (deptId: number, mode: string) => {
    try {
      await api.sections.setMode(deptId, mode);
      toast.success("تم تحديث طريقة القسم");
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const savePostTime = async () => {
    try {
      await api.sections.setPostTime(postTime);
      toast.success("تم حفظ وقت الترحيل");
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const toggleItem = async (it: SectionItemFlag, on: boolean) => {
    setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, returnable: on } : x)));
    try {
      await api.sections.setReturnable(it.id, on);
    } catch (e) {
      toast.error(errMsg(e));
      await load();
    }
  };

  const boxDepts = sections.filter((d) => d.mode !== "none");

  const openPostAll = async () => {
    try {
      setPreview(await api.sections.postPreview());
      setPostOpen(true);
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const confirmPostAll = async () => {
    setPosting(true);
    try {
      const n = await api.sections.postAll();
      toast.success(n > 0 ? `تم ترحيل ${n} سطراً كاستهلاك` : "لا يوجد متبقٍّ للترحيل");
      setPostOpen(false);
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setPosting(false);
    }
  };

  const previewByDept = preview.reduce<Record<string, PostPreviewRow[]>>((acc, r) => {
    (acc[r.department] ??= []).push(r);
    return acc;
  }, {});

  return (
    <div className="space-y-5">
      <PageHeader title="الترجيع" />
      <div className="inline-flex flex-wrap gap-1 rounded-lg border bg-background p-1">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={cn(
              "rounded-md px-3.5 py-1.5 text-sm transition-colors",
              tab === t.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === "box" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-background px-4 py-3">
            <div className="text-sm text-muted-foreground">
              يُرحَّل المتبقي كاستهلاك نهائي، ولا يعود إلى المخزن بعدها.
            </div>
            <Button variant="outline" onClick={openPostAll} disabled={boxDepts.length === 0}>
              ترحيل الكل الآن
            </Button>
          </div>
          {boxDepts.length === 0 && (
            <p className="text-sm text-muted-foreground">لا توجد أقسام تسمح بالترجيع أو الترحيل. حدّدها من تبويب «الأقسام».</p>
          )}
          {boxDepts.map((d) => {
            const lines = stock[d.id] ?? [];
            return (
              <Card key={d.id}>
                <CardHeader>
                  <CardTitle className="flex items-center justify-between text-base">
                    <span>{d.name}</span>
                    <span className="text-xs font-normal text-muted-foreground">{MODES.find((m) => m.value === d.mode)?.label}</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-1">
                  {lines.length === 0 && <div className="py-2 text-sm text-muted-foreground">لا يوجد متبقٍّ عند هذا القسم</div>}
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
        </div>
      )}

      {tab === "sections" && (
        <div className="space-y-4">
          {sections.map((d) => (
            <Card key={d.id}>
              <CardContent className="space-y-2 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="font-semibold">{d.name}</span>
                  <div className="inline-flex gap-1 rounded-lg border p-1">
                    {MODES.map((m) => (
                      <button
                        key={m.value}
                        type="button"
                        onClick={() => d.mode !== m.value && setMode(d.id, m.value)}
                        className={cn(
                          "rounded-md px-2.5 py-1 text-xs transition-colors",
                          d.mode === m.value ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent",
                        )}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">{MODES.find((m) => m.value === d.mode)?.hint}</p>
              </CardContent>
            </Card>
          ))}
          <Card>
            <CardContent className="flex flex-wrap items-center gap-3 py-4 text-sm">
              <span className="font-semibold">وقت الترحيل التلقائي</span>
              <Input dir="ltr" className="w-28" value={postTime} onChange={(e) => setPostTime(e.target.value)} placeholder="23:30" />
              <Button size="sm" onClick={savePostTime}>
                حفظ الوقت
              </Button>
              <span className="text-xs text-muted-foreground">يسري على كل الأصناف في الأقسام التلقائية.</span>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === "items" && (
        <Card>
          <CardContent className="space-y-3 py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-muted-foreground">
                الأصناف القابلة للترجيع: <span className="font-semibold text-foreground">{items.filter((i) => i.returnable).length}</span> من {items.length}
              </div>
              <Input className="w-56" placeholder="بحث عن صنف" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
            <div className="divide-y">
              {filteredItems.map((it) => (
                <label key={it.id} className="flex cursor-pointer items-center justify-between gap-3 py-2.5 text-sm">
                  <span>
                    <span className="font-medium">{it.name}</span>
                    <span className="ms-2 text-xs text-muted-foreground">{it.baseUnit}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">{it.returnable ? "قابل للترجيع" : "استهلاك مباشر"}</span>
                    <input type="checkbox" className="size-4" checked={it.returnable} onChange={(e) => void toggleItem(it, e.target.checked)} />
                  </span>
                </label>
              ))}
              {filteredItems.length === 0 && <div className="py-4 text-sm text-muted-foreground">لا توجد أصناف مطابقة</div>}
            </div>
          </CardContent>
        </Card>
      )}

      {tab === "history" && (
        <Card>
          <CardContent className="py-4">
            {history.length === 0 ? (
              <div className="text-sm text-muted-foreground">لا توجد عمليات ترجيع بعد</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-right text-muted-foreground">
                      <th className="py-2 font-medium">الوقت</th>
                      <th className="py-2 font-medium">القسم</th>
                      <th className="py-2 font-medium">الصنف</th>
                      <th className="py-2 font-medium">الكمية</th>
                      <th className="py-2 font-medium">ملاحظة</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.id} className="border-b last:border-0">
                        <td className="py-2">
                          <DateText iso={h.at} />
                        </td>
                        <td className="py-2">{h.department}</td>
                        <td className="py-2">{h.itemName}</td>
                        <td className="py-2 tabular-nums">
                          {h.qty} {h.baseUnit}
                        </td>
                        <td className="py-2 text-muted-foreground">{h.note || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Dialog open={postOpen} onOpenChange={(o) => !posting && setPostOpen(o)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>تأكيد ترحيل المتبقي</DialogTitle>
          </DialogHeader>
          {preview.length === 0 ? (
            <p className="text-sm text-muted-foreground">لا يوجد متبقٍّ للترحيل.</p>
          ) : (
            <div className="max-h-72 space-y-3 overflow-y-auto text-sm">
              {Object.entries(previewByDept).map(([dept, rows]) => (
                <div key={dept}>
                  <div className="mb-1 font-semibold">{dept}</div>
                  <ul className="space-y-1 ps-4">
                    {rows.map((r, i) => (
                      <li key={i} className="flex justify-between gap-3">
                        <span>{r.itemName}</span>
                        <span className="tabular-nums">
                          {r.qty} {r.baseUnit}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
            تحذير: هذا الإجراء نهائي. ما يُرحَّل يُسجَّل استهلاكاً ويختفي من صندوق الترجيع، ولا يمكن إرجاعه إلى المخزن.
          </div>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button variant="destructive" onClick={confirmPostAll} disabled={posting || preview.length === 0}>
              {posting ? "جارٍ الترحيل…" : "ترحيل نهائياً"}
            </Button>
            <Button variant="outline" onClick={() => setPostOpen(false)} disabled={posting}>
              إلغاء
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
              <div className="space-y-1">
                <span className="text-muted-foreground">الكمية ({target.line.baseUnit})</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: "الكل", v: target.line.qty },
                    { label: "النصف", v: Math.floor(target.line.qty / 2) },
                    { label: "الربع", v: Math.floor(target.line.qty / 4) },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      disabled={p.v <= 0}
                      onClick={() => setQty(String(p.v))}
                      className="rounded-md border px-2.5 py-1 text-xs hover:bg-accent disabled:opacity-40"
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <Input type="number" min={1} max={target.line.qty} value={qty} onChange={(e) => setQty(e.target.value)} />
              </div>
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
