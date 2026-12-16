import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Input, Panel, PanelHeader, PanelStat, Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui";
import { api, errMsg, type Named, type Report } from "@/lib/api";
import { periodRange, reportSheet } from "@/lib/shared";
import { Empty, ExportButton, FilterSelect, PageHeader, PrintButton, Th, TYPE_LABEL } from "@/components/common";
import { BarChart3 } from "lucide-react";

const ALL = "all";

const COUNT_LABEL: Record<string, string> = { ...TYPE_LABEL, transfer: "تحويل" };
const COUNT_ORDER = ["in", "out", "transfer", "waste", "adjust"];

export default function ReportsPage() {
  const [warehouses, setWarehouses] = useState<Named[]>([]);
  const [departments, setDepartments] = useState<Named[]>([]);
  const [wh, setWh] = useState(ALL);
  const [dept, setDept] = useState(ALL);
  const [period, setPeriod] = useState("month"); // all | day | month
  const [day, setDay] = useState("");
  const [rangeFrom, setRangeFrom] = useState("");
  const [rangeTo, setRangeTo] = useState("");
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  });
  const [report, setReport] = useState<Report | null>(null);

  useEffect(() => {
    Promise.all([api.warehouses.list(true), api.departments.list(true)])
      .then(([w, d]) => {
        setWarehouses(w);
        setDepartments(d);
      })
      .catch((e) => toast.error(errMsg(e)));
  }, []);

  const filter = useMemo(() => {
    let range: { from: string; to: string } | null = null;
    range = periodRange(period, day, month, rangeFrom, rangeTo);
    return {
      warehouseId: wh === ALL ? 0 : Number(wh),
      departmentId: dept === ALL ? 0 : Number(dept),
      from: range?.from ?? "",
      to: range?.to ?? "",
    };
  }, [wh, dept, period, day, month, rangeFrom, rangeTo]);

  useEffect(() => {
    api.reports
      .get(filter)
      .then(setReport)
      .catch((e) => toast.error(errMsg(e)));
  }, [filter]);

  const counts = useMemo(() => {
    const m = new Map((report?.counts ?? []).map((c) => [c.type, c.count]));
    return COUNT_ORDER.map((t) => ({ type: t, count: m.get(t) ?? 0 }));
  }, [report]);

  return (
    <div>
      <PageHeader title="التقارير">
        <PrintButton
          build={() =>
            report
              ? reportSheet(report, [
                  wh === ALL ? "كل المستودعات" : (warehouses.find((w) => String(w.id) === wh)?.name ?? ""),
                  dept === ALL ? "" : `القسم: ${departments.find((d) => String(d.id) === dept)?.name ?? ""}`,
                  period === "day" && day ? `يوم ${day}` : period === "month" && month ? `شهر ${month}` : "كل الفترات",
                ])
              : Promise.reject(new Error("التقرير لم يُحمَّل بعد"))
          }
        />
        <ExportButton run={() => api.exports.report(filter)} label="تصدير التقرير" />
      </PageHeader>
      <div className="mb-4 flex flex-wrap items-center gap-2">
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
            { value: ALL, label: "كل الأقسام (للاستهلاك)" },
            ...departments.map((d) => ({ value: String(d.id), label: d.name })),
          ]}
        />
        <FilterSelect
          className="w-32"
          value={period}
          onChange={setPeriod}
          options={[
            { value: "all", label: "كل الفترات" },
            { value: "day", label: "يوم" },
            { value: "today", label: "اليوم" },
{ value: "week", label: "آخر 7 أيام" },
{ value: "month", label: "شهر" },
{ value: "custom", label: "فترة مخصصة" },
          ]}
        />
        {period === "custom" && (
<>
<Input type="date" dir="ltr" className="w-40" value={rangeFrom} onChange={(e) => setRangeFrom(e.target.value)} />
<Input type="date" dir="ltr" className="w-40" value={rangeTo} onChange={(e) => setRangeTo(e.target.value)} />
</>
)}
{period === "day" && (
          <Input type="date" dir="ltr" className="w-44" value={day} onChange={(e) => setDay(e.target.value)} />
        )}
        {period === "month" && (
          <Input type="month" dir="ltr" className="w-44" value={month} onChange={(e) => setMonth(e.target.value)} />
        )}
      </div>

      {!report ? (
        <div className="text-muted-foreground">جارٍ التحميل…</div>
      ) : (
        <div className="space-y-5">
          <Panel>
            <PanelHeader title="ملخص التقرير" description="عدد الحركات حسب النوع" />
            <div className="grid grid-cols-5 gap-3 p-4">
              {counts.map((c) => (
                <PanelStat key={c.type} label={COUNT_LABEL[c.type]}>
                  <span className="tabular text-2xl">{c.count}</span>
                </PanelStat>
              ))}
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="الاستهلاك حسب القسم" />
            <div className="p-2">
              {report.consumption.length === 0 ? (
                <Empty icon={BarChart3}>لا يوجد صرف في هذه الفترة</Empty>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <Th>القسم</Th>
                      <Th>الصنف</Th>
                      <Th>المستودع</Th>
                      <Th>الكمية المصروفة</Th>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.consumption.map((r) => (
                      <TableRow key={`${r.department}-${r.itemId}`}>
                        <TableCell className="font-medium">{r.department || "—"}</TableCell>
                        <TableCell>{r.itemName}</TableCell>
                        <TableCell className="text-muted-foreground">{r.warehouseName}</TableCell>
                        <TableCell>{r.totalText}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="التالف والهالك" />
            <div className="p-2">
              {report.waste.length === 0 ? (
                <Empty icon={BarChart3}>لا يوجد تالف في هذه الفترة</Empty>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <Th>الصنف</Th>
                      <Th>المستودع</Th>
                      <Th>الكمية التالفة</Th>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.waste.map((r) => (
                      <TableRow key={r.itemId}>
                        <TableCell className="font-medium">{r.itemName}</TableCell>
                        <TableCell className="text-muted-foreground">{r.warehouseName}</TableCell>
                        <TableCell className="text-red-600">{r.totalText}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          </Panel>
        </div>
      )}
    </div>
  );
}
