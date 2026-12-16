import type { KeyboardEvent as ReactKeyboardEvent } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button, Card, Input, Panel, PanelHeader, PanelStat, Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui";
import { api, errMsg, type Item, type Named } from "@/lib/api";
import { ConfirmDialog, Empty, FilterSelect, PageHeader, QtyField, Th, defaultUnitId } from "@/components/common";
import { Warehouse } from "lucide-react";
import { useAppActions } from "@/lib/context";

interface Line {
  qty: string;
  unitId: number;
}

/** جرد مستودع: أدخل الكمية الفعلية للأصناف التي تغيّرت فقط، وتُترك البقية فارغة. */
export default function InventoryPage() {
  const [warehouses, setWarehouses] = useState<Named[]>([]);
  const [wh, setWh] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [lines, setLines] = useState<Record<number, Line>>({});
  const [search, setSearch] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const { goTo } = useAppActions();

  useEffect(() => {
    api.warehouses
      .list()
      .then((w) => {
        setWarehouses(w);
        if (w[0]) setWh(String(w[0].id));
      })
      .catch((e) => toast.error(errMsg(e)));
  }, []);

  const load = useCallback(async () => {
    if (!wh) return;
    try {
      setItems(await api.items.list({ warehouseId: Number(wh) }));
      setLines({});
    } catch (e) {
      toast.error(errMsg(e));
    }
  }, [wh]);

  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const s = search.trim();
    return s ? items.filter((i) => i.name.includes(s)) : items;
  }, [items, search]);

  const filled = items.filter((i) => lines[i.id]?.qty.trim());

  const patch = (item: Item, p: Partial<Line>) =>
    setLines((ls) => {
      const current = ls[item.id];
      return {
        ...ls,
        [item.id]: {
          qty: p.qty ?? current?.qty ?? "",
          unitId: p.unitId ?? current?.unitId ?? defaultUnitId(item.units, "large"),
        },
      };
    });

  const save = async () => {
    setBusy(true);
    try {
      const res = await api.inventory.apply({
        warehouseId: Number(wh),
        note,
        lines: filled.map((i) => ({ itemId: i.id, qty: lines[i.id].qty, unitId: lines[i.id].unitId })),
      });
      toast.success(
        res.adjusted > 0
          ? `تم تسجيل تسوية لـ ${res.adjusted} صنف` + (res.unchanged ? ` (${res.unchanged} مطابق للرصيد)` : "")
          : "كل الكميات المُدخلة مطابقة للرصيد؛ لم تُسجَّل أي تسوية",
      );
      setConfirmOpen(false);
      setNote("");
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };


  // Enter في خانة الكمية ينقل التركيز إلى الكمية التالية في الجدول
  const focusNextOnEnter = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return;
    const inputs = Array.from(e.currentTarget.querySelectorAll<HTMLInputElement>("input"));
    const idx = inputs.indexOf(e.target);
    if (idx >= 0 && idx + 1 < inputs.length) {
      e.preventDefault();
      inputs[idx + 1].focus();
    }
  };

  return (
    <div>
      <PageHeader title="الجرد وتسوية الرصيد">
        <Button onClick={() => setConfirmOpen(true)} disabled={busy || filled.length === 0}>
          {busy ? "جارٍ الحفظ…" : `حفظ التسوية (${filled.length})`}
        </Button>
      </PageHeader>

      {warehouses.length === 0 ? (
        <Card>
          <Empty
            icon={Warehouse}
            action={{ label: "إدارة المستودعات", onClick: () => goTo("lookups") }}
          >
            لا توجد مستودعات بعد.
          </Empty>
        </Card>
      ) : (
        <>
          <div className="mb-3 flex items-center gap-3">
            <FilterSelect
              value={wh}
              onChange={setWh}
              placeholder="اختر المستودع"
              options={warehouses.map((w) => ({ value: String(w.id), label: w.name }))}
            />
            <Input
              className="w-64"
              placeholder="بحث باسم الصنف…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <Input
              className="w-64"
              placeholder="ملاحظة للتسوية (اختياري)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
          <p className="mb-3 text-sm text-muted-foreground">
            أدخل الكمية الفعلية الموجودة للأصناف التي تغيّرت فقط. الأصناف المتروكة فارغة لا يتغير رصيدها، وتُسجَّل
            الفروق كحركة «جرد» دون حذف أي سجل.
          </p>

          <Panel>
            <PanelHeader
              title={warehouses.find((w) => String(w.id) === wh)?.name ?? "تسوية المستودع"}
              description="الكميات الفعلية للأصناف المتغيرة فقط"
              trailing={
                <div className="flex items-end gap-5">
                  <PanelStat label="الأصناف"><span className="tabular">{shown.length}</span></PanelStat>
                  <PanelStat label="المعدّلة"><span className="tabular">{filled.length}</span></PanelStat>
                </div>
              }
            />
            <div className="p-2">
              {shown.length === 0 ? (
                <Empty>لا توجد أصناف في هذا المستودع.</Empty>
              ) : (
                <div onKeyDown={focusNextOnEnter}>
                <Table stickyHeader>
                  <TableHeader>
                    <TableRow>
                      <Th>الصنف</Th>
                      <Th>الرصيد الحالي</Th>
                      <Th>الكمية الفعلية</Th>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shown.map((i) => {
                      const l = lines[i.id] ?? { qty: "", unitId: defaultUnitId(i.units, "large") };
                      return (
                        <TableRow key={i.id}>
                          <TableCell className="font-medium">{i.name}</TableCell>
                          <TableCell>{i.balanceText}</TableCell>
                          <TableCell>
                            <QtyField
                              units={i.units}
                              baseUnit={i.baseUnit}
                              qty={l.qty}
                              unitId={l.unitId}
                              placeholder="لم يتغير"
                              onQty={(v) => patch(i, { qty: v })}
                              onUnit={(u) => patch(i, { unitId: u })}
                            />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
                </div>
              )}
            </div>
          </Panel>
        </>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="تأكيد حفظ التسوية"
        description={`هل تريد حفظ التسوية وتعديل أرصدة ${filled.length} صنف بناءً على الكميات الفعلية؟`}
        onConfirm={save}
        confirmLabel="نعم، حفظ التسوية"
        cancelLabel="لا، إلغاء"
      />
    </div>
  );
}
