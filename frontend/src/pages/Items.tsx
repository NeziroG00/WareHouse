import { useCallback, useEffect, useMemo, useState } from "react";
import { Package, Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, Card, Input, Panel, PanelHeader, PanelStat, Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui";
import { api, errMsg, type Item, type MoveKind, type Named } from "@/lib/api";
import { cn, stockSheet } from "@/lib/shared";
import { AlertBadge, Empty, ExportButton, PageHeader, PrintButton, Th } from "@/components/common";
import { ItemDialog } from "@/components/ItemDialog";
import { useAppActions } from "@/lib/context";

export default function ItemsPage({
  onMove,
  reloadTick = 0,
}: {
  onMove: (kind: MoveKind, itemId?: number) => void;
  reloadTick?: number;
}) {
  const [warehouses, setWarehouses] = useState<Named[]>([]);
  const [wh, setWh] = useState(0); // 0 = الكل
  const [search, setSearch] = useState("");
  const [showInactive, setShowInactive] = useState(false);
  const [status, setStatus] = useState<"all" | "low" | "near">("all");
  const [sort, setSort] = useState<"name" | "status">("status");
  const [items, setItems] = useState<Item[] | null>(null);
  const [dialog, setDialog] = useState<{ open: boolean; item?: Item }>({ open: false });
  const { goTo } = useAppActions();

  useEffect(() => {
    api.warehouses
      .list()
      .then(setWarehouses)
      .catch((e) => toast.error(errMsg(e)));
  }, []);

  const load = useCallback(async () => {
    try {
      setItems(await api.items.list({ warehouseId: wh, search, includeInactive: showInactive }));
    } catch (e) {
      toast.error(errMsg(e));
    }
  }, [wh, search, showInactive]);

  // يُعاد التحميل عند أي حركة دون إعادة تركيب الصفحة، فتبقى الفلاتر والبحث كما هي
  useEffect(() => {
    void load();
  }, [load, reloadTick]);

  // الفلاتر والترتيب يعملان على القائمة المحمّلة (أسرع من إعادة الاستعلام)
  const shownItems = useMemo(() => {
    const list = (items ?? []).filter((i) => status === "all" || i.alert === status);
    const rank = { low: 0, near: 1, ok: 2 } as Record<string, number>;
    return [...list].sort((a, b) =>
      sort === "status"
        ? (rank[a.alert] ?? 3) - (rank[b.alert] ?? 3) || a.name.localeCompare(b.name, "ar")
        : a.name.localeCompare(b.name, "ar"),
    );
  }, [items, status, sort]);

  const chip = (id: number, label: string) => (
    <button
      key={id}
      type="button"
      onClick={() => setWh(id)}
      className={cn(
        "rounded-full border px-4 py-1.5 text-sm transition-colors",
        wh === id ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent",
      )}
    >
      {label}
    </button>
  );

  return (
    <div>
      <PageHeader title="الأصناف والأرصدة">
        <PrintButton
          build={() =>
            stockSheet(
              items ?? [],
              [wh === 0 ? "كل المستودعات" : (warehouses.find((w) => w.id === wh)?.name ?? ""), search ? `بحث: ${search}` : ""],
            )
          }
        />
        <ExportButton run={() => api.exports.stock(wh)} label="تصدير الأرصدة" />
        <Button onClick={() => setDialog({ open: true })} disabled={warehouses.length === 0}>
          <Plus className="size-4" /> صنف جديد
        </Button>
      </PageHeader>

      {warehouses.length === 0 ? (
        <Card>
          <Empty
            icon={Package}
            action={{ label: "إدارة المستودعات", onClick: () => goTo("lookups") }}
          >
            ابدأ بإضافة مستودع من صفحة «المستودعات والأقسام»، ثم أضف أصنافك.
          </Empty>
        </Card>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            {chip(0, "كل المستودعات")}
            {warehouses.map((w) => chip(w.id, w.name))}
          </div>

          <div className="mb-3 flex items-center gap-4">
            <Input
              className="w-72"
              placeholder="بحث باسم الصنف…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
              إظهار الأصناف المعطّلة
            </label>
          </div>

          <div className="mb-3 flex flex-wrap items-center gap-2">
            {(
              [
                { v: "all", l: "الكل" },
                { v: "low", l: "العجز فقط" },
                { v: "near", l: "قارب على النفاد" },
              ] as const
            ).map((o) => (
              <button
                key={o.v}
                type="button"
                onClick={() => setStatus(o.v)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs transition-colors",
                  status === o.v ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent",
                )}
              >
                {o.l}
              </button>
            ))}
            <span className="mx-2 h-5 border-s" />
            <label className="flex items-center gap-2 text-sm text-muted-foreground">
              ترتيب:
              <select
                className="h-8 rounded-md border bg-background px-2 text-sm"
                value={sort}
                onChange={(e) => setSort(e.target.value as "name" | "status")}
              >
                <option value="status">حسب الحالة (العجز أولاً)</option>
                <option value="name">حسب الاسم</option>
              </select>
            </label>
          </div>

          <Panel>
            <PanelHeader
              title="الأصناف والأرصدة"
              description="قائمة الأصناف المطابقة للمرشحات الحالية"
              trailing={
                <div className="flex items-end gap-5">
                  <PanelStat label="عدد الأصناف" className="text-end">
                    <span className="tabular">{items?.length ?? 0}</span>
                  </PanelStat>
                  <PanelStat label="قارب على النفاد" className="text-end">
                    <span className="tabular">{items?.filter((i) => i.alert === "near").length ?? 0}</span>
                  </PanelStat>
                  <PanelStat label="منخفضة" tone="bad" className="text-end">
                    <span className="tabular">{items?.filter((i) => i.alert === "low").length ?? 0}</span>
                  </PanelStat>
                </div>
              }
            />
            <div className="p-2">
              {items === null ? (
                <Empty>جارٍ التحميل…</Empty>
              ) : shownItems.length === 0 ? (
                <Empty>لا توجد أصناف مطابقة.</Empty>
              ) : (
                <Table stickyHeader>
                  <TableHeader>
                    <TableRow>
                      <Th>الصنف</Th>
                      <Th>المستودع</Th>
                      <Th>الرصيد</Th>
                      <Th>الحد الأدنى</Th>
                      <Th>الحالة</Th>
                      <Th />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shownItems.map((i) => (
                      <TableRow key={i.id} className={i.isActive ? "" : "opacity-60"}>
                        <TableCell className="font-medium">
                          {i.name} {!i.isActive && <Badge variant="secondary">معطّل</Badge>}
                        </TableCell>
                        <TableCell>{i.warehouseName}</TableCell>
                        <TableCell className="font-medium">{i.balanceText}</TableCell>
                        <TableCell className="text-muted-foreground">{i.minQty > 0 ? i.minText : "—"}</TableCell>
                        <TableCell>{i.isActive && <AlertBadge level={i.alert} />}</TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            {i.isActive && (
                              <>
                                <Button variant="outline" size="sm" onClick={() => onMove("in", i.id)}>
                                  توريد
                                </Button>
                                <Button variant="outline" size="sm" onClick={() => onMove("out", i.id)}>
                                  صرف
                                </Button>
                                <Button variant="outline" size="sm" onClick={() => onMove("transfer", i.id)}>
                                  تحويل
                                </Button>
                                <Button variant="outline" size="sm" onClick={() => onMove("waste", i.id)}>
                                  تالف
                                </Button>
                              </>
                            )}
                            <Button variant="ghost" size="sm" onClick={() => setDialog({ open: true, item: i })}>
                              تعديل
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          </Panel>
        </>
      )}

      <ItemDialog
        open={dialog.open}
        onOpenChange={(o) => setDialog({ ...dialog, open: o })}
        item={dialog.item}
        warehouses={warehouses}
        defaultWarehouseId={wh}
        onDone={load}
      />
    </div>
  );
}
