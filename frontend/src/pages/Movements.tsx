import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, errMsg, type Movement, type Named } from "@/lib/api";
import { dayRange, monthRange } from "@/lib/dates";
import { FilterSelect, PageHeader, PrintButton } from "@/components/common";
import { useSettings } from "@/lib/settings";
import { movementsSheet } from "@/lib/sheets";
import { MovementTable } from "@/components/MovementTable";
import { ExportButton } from "@/components/ExportButton";

const PAGE = 50;
const ALL = "all";

const TYPES = [
  { value: ALL, label: "كل الأنواع" },
  { value: "in", label: "توريد" },
  { value: "out", label: "صرف" },
  { value: "transfer", label: "تحويل" },
  { value: "waste", label: "تالف" },
  { value: "adjust", label: "جرد" },
];

export default function MovementsPage() {
  const { settings } = useSettings();
  const [warehouses, setWarehouses] = useState<Named[]>([]);
  const [departments, setDepartments] = useState<Named[]>([]);
  const [wh, setWh] = useState(ALL);
  const [dept, setDept] = useState(ALL);
  const [type, setType] = useState(ALL);
  const [period, setPeriod] = useState("all"); // all | day | month
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [search, setSearch] = useState("");
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<Movement[]>([]);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    Promise.all([api.warehouses.list(true), api.departments.list(true)])
      .then(([w, d]) => {
        setWarehouses(w);
        setDepartments(d);
      })
      .catch((e) => toast.error(errMsg(e)));
  }, []);

  // أي تغيير في الفلاتر يعيد الصفحة إلى البداية
  useEffect(() => setOffset(0), [wh, dept, type, period, day, month, search]);

  // الفلاتر الحالية (بدون ترقيم الصفحات) تُستخدم للعرض وللتصدير معاً
  const filters = useMemo(() => {
    let range: { from: string; to: string } | null = null;
    if (period === "day" && day) range = dayRange(day);
    if (period === "month" && month) range = monthRange(month);
    return {
      warehouseId: wh === ALL ? 0 : Number(wh),
      departmentId: dept === ALL ? 0 : Number(dept),
      type: type === ALL ? "" : type,
      from: range?.from ?? "",
      to: range?.to ?? "",
      search,
    };
  }, [wh, dept, type, period, day, month, search]);

  const load = useCallback(async () => {
    try {
      const p = await api.movements.list({ ...filters, limit: PAGE, offset });
      setRows(p.rows);
      setTotal(p.total);
    } catch (e) {
      toast.error(errMsg(e));
    }
  }, [filters, offset]);

  useEffect(() => {
    void load();
  }, [load]);

  const pages = Math.max(1, Math.ceil(total / PAGE));
  const page = Math.floor(offset / PAGE) + 1;

  return (
    <div>
      <PageHeader title="سجل الحركات">
        <PrintButton
          build={() =>
            movementsSheet(filters, settings.dateDisplay, [
              wh === ALL ? "كل المستودعات" : (warehouses.find((w) => String(w.id) === wh)?.name ?? ""),
              dept === ALL ? "" : (departments.find((d) => String(d.id) === dept)?.name ?? ""),
              TYPES.find((t) => t.value === type)?.label ?? "",
              period === "day" && day ? `يوم ${day}` : period === "month" && month ? `شهر ${month}` : "كل الفترات",
            ].filter((x) => x && x !== "كل الأنواع"))
          }
        />
        <ExportButton run={() => api.exports.movements(filters)} />
      </PageHeader>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <FilterSelect
          value={wh}
          onChange={setWh}
          options={[
            { value: ALL, label: "كل المستودعات" },
            ...warehouses.map((w) => ({ value: String(w.id), label: w.name })),
          ]}
        />
        <FilterSelect
          value={dept}
          onChange={setDept}
          options={[
            { value: ALL, label: "كل الأقسام" },
            ...departments.map((d) => ({ value: String(d.id), label: d.name })),
          ]}
        />
        <FilterSelect value={type} onChange={setType} options={TYPES} />
        <FilterSelect
          className="w-32"
          value={period}
          onChange={setPeriod}
          options={[
            { value: "all", label: "كل الفترات" },
            { value: "day", label: "يوم" },
            { value: "month", label: "شهر" },
          ]}
        />
        {period === "day" && (
          <Input type="date" dir="ltr" className="w-44" value={day} onChange={(e) => setDay(e.target.value)} />
        )}
        {period === "month" && (
          <Input type="month" dir="ltr" className="w-44" value={month} onChange={(e) => setMonth(e.target.value)} />
        )}
        <Input
          className="w-56"
          placeholder="بحث باسم الصنف…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <Card className="p-2">
        <MovementTable rows={rows} />
      </Card>

      <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
        <span className="tabular">إجمالي الحركات: {total}</span>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - PAGE))}
          >
            السابق
          </Button>
          <span className="tabular">
            {page} / {pages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setOffset(offset + PAGE)}>
            التالي
          </Button>
        </div>
      </div>
    </div>
  );
}
