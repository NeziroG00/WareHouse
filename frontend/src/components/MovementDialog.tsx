import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, errMsg, type Item, type MoveKind, type Named } from "@/lib/api";
import { cn } from "@/lib/utils";
import { FilterSelect, ItemPicker, QtyField, defaultUnitId } from "./common";
import { ConfirmDialog } from "./ConfirmDialog";

const KINDS: { key: MoveKind; label: string; done: string }[] = [
  { key: "in", label: "توريد", done: "تم التوريد" },
  { key: "out", label: "صرف لقسم", done: "تم الصرف" },
  { key: "transfer", label: "تحويل", done: "تم التحويل" },
  { key: "waste", label: "تالف / هالك", done: "تم تسجيل التالف" },
];

export function MovementDialog({
  open,
  onOpenChange,
  kind: initialKind,
  itemId: initialItemId,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  kind: MoveKind;
  itemId?: number;
  onDone: () => void;
}) {
  const [kind, setKind] = useState<MoveKind>(initialKind);
  const [items, setItems] = useState<Item[]>([]);
  const [warehouses, setWarehouses] = useState<Named[]>([]);
  const [departments, setDepartments] = useState<Named[]>([]);
  const [itemId, setItemId] = useState(0);
  const [qty, setQty] = useState("");
  const [unitId, setUnitId] = useState(0);
  const [deptId, setDeptId] = useState("");
  const [toWh, setToWh] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // تحميل القوائم وتهيئة النموذج عند كل فتح
  useEffect(() => {
    if (!open) return;
    setKind(initialKind);
    setItemId(initialItemId ?? 0);
    setQty("");
    setUnitId(0);
    setDeptId("");
    setToWh("");
    setNote("");
    Promise.all([api.items.list(), api.warehouses.list(), api.departments.list()])
      .then(([i, w, d]) => {
        setItems(i);
        setWarehouses(w);
        setDepartments(d);
      })
      .catch((e) => toast.error(errMsg(e)));
  }, [open, initialKind, initialItemId]);

  const item = useMemo(() => items.find((i) => i.id === itemId), [items, itemId]);

  // الوحدة الافتراضية: الأكبر عند التوريد/التحويل، والأصغر عند الصرف/التالف
  useEffect(() => {
    if (!item) {
      setUnitId(0);
      return;
    }
    setUnitId(defaultUnitId(item.units, kind === "in" || kind === "transfer" ? "large" : "base"));
    setToWh("");
  }, [item, kind]);

  const submit = async () => {
    if (!item) return toast.error("اختر الصنف");
    if (!qty.trim()) return toast.error("أدخل الكمية");
    const input = {
      itemId: item.id,
      qty,
      unitId,
      departmentId: Number(deptId) || 0,
      toWarehouseId: Number(toWh) || 0,
      note,
      purchasePriceMinor: 0,
      lineDiscountMinor: 0,
      discountPercentMilli: 0,
      supplierName: "",
      invoiceNo: "",
      freeName: "",
    };
    setBusy(true);
    try {
      const fn = {
        in: api.movements.receive,
        out: api.movements.issue,
        transfer: api.movements.transfer,
        waste: api.movements.waste,
      }[kind];
      const res = await fn(input);
      const label = KINDS.find((k) => k.key === kind)!.done;
      toast.success(`${label}: ${res.itemName} — الرصيد الآن ${res.balanceText}`);
      setConfirmOpen(false);
      onOpenChange(false);
      onDone();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader className="sm:text-start">
          <DialogTitle>حركة مخزون جديدة</DialogTitle>
          <DialogDescription>اختر نوع الحركة والصنف والكمية. يتم التحويل بين الوحدات تلقائياً.</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">
          {KINDS.map((k) => (
            <button
              key={k.key}
              type="button"
              onClick={() => setKind(k.key)}
              className={cn(
                "rounded-md px-2 py-1.5 text-sm font-medium transition-colors",
                kind === k.key ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {k.label}
            </button>
          ))}
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>الصنف</Label>
            <ItemPicker items={items} value={itemId} onChange={setItemId} />
            {item && (
              <p className="text-xs text-muted-foreground">
                الرصيد الحالي في «{item.warehouseName}»:{" "}
                <span className="font-medium text-foreground">{item.balanceText}</span>
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label>الكمية</Label>
            <QtyField
              units={item?.units ?? []}
              baseUnit={item?.baseUnit ?? ""}
              qty={qty}
              unitId={unitId}
              onQty={setQty}
              onUnit={setUnitId}
              disabled={!item}
            />
          </div>

          {kind === "out" && (
            <div className="space-y-1.5">
              <Label>القسم</Label>
              <FilterSelect
                className="w-full"
                value={deptId}
                onChange={setDeptId}
                placeholder="اختر القسم"
                options={departments.map((d) => ({ value: String(d.id), label: d.name }))}
              />
              {departments.length === 0 && (
                <p className="text-xs text-amber-600">لا توجد أقسام؛ أضفها من صفحة «المستودعات والأقسام».</p>
              )}
            </div>
          )}

          {kind === "transfer" && (
            <div className="space-y-1.5">
              <Label>إلى المستودع</Label>
              <FilterSelect
                className="w-full"
                value={toWh}
                onChange={setToWh}
                placeholder="اختر المستودع الهدف"
                options={warehouses
                  .filter((w) => w.id !== item?.warehouseId)
                  .map((w) => ({ value: String(w.id), label: w.name }))}
              />
              <p className="text-xs text-muted-foreground">
                إن لم يكن للصنف سجل في المستودع الهدف فسيُنشأ له تلقائياً بنفس الاسم والوحدات.
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label>ملاحظة (اختياري)</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-start">
          <Button onClick={() => setConfirmOpen(true)} disabled={busy}>
            {busy ? "جارٍ الحفظ…" : "حفظ الحركة"}
          </Button>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            إلغاء
          </Button>
        </DialogFooter>
      </DialogContent>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`تأكيد ${KINDS.find((k) => k.key === kind)?.label ?? "الحركة"}`}
        description={`هل تريد إكمال هذه العملية للصنف «${item?.name ?? "المحدد"}» بكمية ${qty || "0"}؟`}
        confirmLabel="تأكيد وإكمال العملية"
        busy={busy}
        onConfirm={() => { void submit(); }}
      />
    </Dialog>
  );
}
