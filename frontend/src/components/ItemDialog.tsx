import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from "@/components/ui";
import { api, errMsg, type Item, type Named } from "@/lib/api";
import { useSettings } from "@/lib/context";
import { ConfirmDialog, FilterSelect } from "./common";

interface Row {
  name: string;
  factor: string;
}

const UNIT_SUGGESTIONS = ["جرام", "ملليلتر", "حبة", "كيلو", "لتر", "علبة"];

export function ItemDialog({
  open,
  onOpenChange,
  item,
  warehouses,
  defaultWarehouseId,
  onDone,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  item?: Item; // غير معرَّف = صنف جديد
  warehouses: Named[];
  defaultWarehouseId: number;
  onDone: () => void;
}) {
  const { settings } = useSettings();
  const [name, setName] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [baseUnit, setBaseUnit] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [minQty, setMinQty] = useState("");
  const [minUnit, setMinUnit] = useState("");
  const [warn, setWarn] = useState("20");
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // «حفظ وإضافة آخر»: يبقي النافذة مفتوحة بكل الإعدادات ويفرّغ الاسم فقط
  const [keepNext, setKeepNext] = useState(false);
  const [activeConfirm, setActiveConfirm] = useState(false);
  const [adminOn, setAdminOn] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  useEffect(() => {
    const sync = () => {
      api.admin.status().then(setAdminOn).catch(() => setAdminOn(false));
    };
    sync();
    window.addEventListener("admin:state", sync);
    return () => window.removeEventListener("admin:state", sync);
  }, []);
  const deleteItem = async () => {
    if (!item) return;
    try {
      await api.items.deleteEmpty(item.id);
      toast.success("تم حذف الصنف نهائياً");
      setDeleteOpen(false);
      onOpenChange(false);
      onDone();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  useEffect(() => {
    if (!open) return;
    if (item) {
      setName(item.name);
      setWarehouseId(String(item.warehouseId));
      setBaseUnit(item.baseUnit);
      setRows(
        item.units
          .filter((u) => u.factor > 1)
          .sort((a, b) => a.factor - b.factor)
          .map((u) => ({ name: u.name, factor: String(u.factor) })),
      );
      setMinQty(item.minQty > 0 ? item.minInput : "");
      setMinUnit(item.minInputUnit);
      setWarn(String(item.warnPercent));
    } else {
      setName("");
      setWarehouseId(String(defaultWarehouseId || warehouses[0]?.id || ""));
      setBaseUnit("");
      setRows([]);
      setMinQty("");
      setMinUnit("");
      setWarn(String(settings.defaultWarnPercent));
    }
  }, [open, item, defaultWarehouseId, warehouses, settings.defaultWarnPercent]);

  const locked = !!item?.hasMovements;
  const unitNames = [baseUnit, ...rows.map((r) => r.name)].map((n) => n.trim()).filter(Boolean);

  const setRow = (i: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));

  const save = async (keepOpen = false) => {
    if (!name.trim()) return toast.error("أدخل اسم الصنف");
    if (!warehouseId) return toast.error("اختر المستودع");
    if (!baseUnit.trim()) return toast.error("أدخل وحدة الأساس (أصغر وحدة)");
    const input = {
      id: item?.id ?? 0,
      name,
      warehouseId: Number(warehouseId),
      baseUnit,
      units: rows
        .filter((r) => r.name.trim() || r.factor.trim())
        .map((r) => ({ name: r.name, factor: Number(r.factor) || 0 })),
      minQty: minQty.trim(),
      minUnit: unitNames.includes(minUnit) ? minUnit : baseUnit.trim(),
      warnPercent: Number(warn) || 0,
    };
    setBusy(true);
    try {
      if (item) await api.items.update(input);
      else await api.items.create(input);
      toast.success(item ? "تم حفظ التعديلات" : "تمت إضافة الصنف");
      setConfirmOpen(false);
      if (keepOpen === true && !item) {
        setName("");
        onDone();
        return;
      }
      onOpenChange(false);
      onDone();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async () => {
    if (!item) return;
    try {
      await api.items.setActive(item.id, !item.isActive);
      toast.success(item.isActive ? "تم تعطيل الصنف" : "تم تفعيل الصنف");
      onOpenChange(false);
      onDone();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader className="sm:text-start">
          <DialogTitle>{item ? "تعديل الصنف" : "صنف جديد"}</DialogTitle>
          <DialogDescription>
            الرصيد يُخزَّن بأصغر وحدة (وحدة الأساس) ويُعرض مقسّماً على بقية الوحدات.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>اسم الصنف</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </div>
            <div className="space-y-1.5">
              <Label>المستودع</Label>
              <FilterSelect
                className="w-full"
                value={warehouseId}
                onChange={setWarehouseId}
                placeholder="اختر المستودع"
                options={warehouses.map((w) => ({ value: String(w.id), label: w.name }))}
              />
              {locked && <p className="text-xs text-muted-foreground">لا يتغير بعد تسجيل حركات؛ استخدم «تحويل».</p>}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>وحدة الأساس (الأصغر)</Label>
            <Input
              list="unit-suggestions"
              value={baseUnit}
              onChange={(e) => setBaseUnit(e.target.value)}
              disabled={locked}
              placeholder="مثال: جرام"
              className="max-w-60"
            />
            <datalist id="unit-suggestions">
              {UNIT_SUGGESTIONS.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
            <p className="text-xs text-muted-foreground">
              اختر أصغر وحدة تحتاج التعامل بها (جرام للمواد الجافة، حبة للعلب). لا يمكن إدخال كمية أدق منها.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>وحدات أكبر (كيلو، كيس، صندوق…)</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRows([...rows, { name: "", factor: "" }])}
              >
                <Plus className="size-4" /> إضافة وحدة
              </Button>
            </div>
            {rows.map((r, i) => (
              <div key={i} className="flex items-center gap-2">
                <Input
                  className="w-40"
                  placeholder="الاسم (كيس)"
                  value={r.name}
                  onChange={(e) => setRow(i, { name: e.target.value })}
                />
                <span className="text-sm text-muted-foreground">الواحدة =</span>
                <Input
                  dir="ltr"
                  inputMode="numeric"
                  className="tabular w-32 text-start"
                  placeholder="50000"
                  value={r.factor}
                  onChange={(e) => setRow(i, { factor: e.target.value.replace(/\D/g, "") })}
                />
                <span className="text-sm text-muted-foreground">{baseUnit.trim() || "وحدة أساس"}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setRows(rows.filter((_, k) => k !== i))}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-4 rounded-lg border p-3">
            <div className="space-y-1.5">
              <Label>الحد الأدنى (للتنبيه بالعجز)</Label>
              <div className="flex gap-2">
                <Input
                  dir="ltr"
                  inputMode="decimal"
                  className="tabular w-28 text-start"
                  placeholder="0"
                  value={minQty}
                  onChange={(e) => setMinQty(e.target.value)}
                />
                <FilterSelect
                  className="w-36"
                  value={unitNames.includes(minUnit) ? minUnit : baseUnit.trim()}
                  onChange={setMinUnit}
                  placeholder="الوحدة"
                  options={unitNames.map((n) => ({ value: n, label: n }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>نسبة التحذير قبل النفاد (%)</Label>
              <Input
                dir="ltr"
                inputMode="numeric"
                className="tabular w-28 text-start"
                value={warn}
                onChange={(e) => setWarn(e.target.value.replace(/\D/g, ""))}
              />
              <p className="text-xs text-muted-foreground">يظهر تحذير عندما يقترب الرصيد من الحد الأدنى بهذه النسبة.</p>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <div className="flex gap-2">
            <Button
              onClick={() => {
                setKeepNext(false);
                setConfirmOpen(true);
              }}
              disabled={busy}
            >
              {busy ? "جارٍ الحفظ…" : "حفظ"}
            </Button>
            {!item && (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setKeepNext(true);
                  setConfirmOpen(true);
                }}
              >
                حفظ وإضافة آخر بنفس الإعدادات
              </Button>
            )}
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              إلغاء
            </Button>
          </div>
          {item && (
            <Button variant="ghost" className="text-destructive" onClick={() => setActiveConfirm(true)}>
              {item.isActive ? "تعطيل الصنف" : "تفعيل الصنف"}
            </Button>
          )}
          {item && adminOn && (
            <Button variant="ghost" className="text-destructive" onClick={() => setDeleteOpen(true)}>
              حذف نهائي
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="حذف نهائي"
        description="يُحذف الصنف نهائياً إن كان رصيده صفراً ولا توجد له أي حركة. هل تريد المتابعة؟"
        confirmLabel="حذف نهائي"
        destructive
        onConfirm={deleteItem}
      />
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={item ? "تأكيد تعديل الصنف" : "تأكيد إضافة الصنف"}
        description={`هل تريد ${item ? "حفظ تعديلات" : "إضافة"} الصنف «${name || "المحدد"}»؟`}
        confirmLabel="تأكيد وإكمال العملية"
        busy={busy}
        onConfirm={() => { void save(keepNext); }}
      />
      <ConfirmDialog
        open={activeConfirm}
        onOpenChange={setActiveConfirm}
        title={item?.isActive ? "تأكيد تعطيل الصنف" : "تأكيد تفعيل الصنف"}
        description={`هل تريد ${item?.isActive ? "تعطيل" : "تفعيل"} الصنف «${item?.name ?? "المحدد"}»؟`}
        confirmLabel={item?.isActive ? "تأكيد التعطيل" : "تأكيد التفعيل"}
        destructive={!!item?.isActive}
        onConfirm={() => { void toggleActive(); setActiveConfirm(false); }}
      />
    </Dialog>
  );
}
