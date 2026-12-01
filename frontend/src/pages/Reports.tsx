import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { api, errMsg, type Named, type Report } from "@/lib/api";
import { dayRange, monthRange } from "@/lib/dates";
import { Empty, FilterSelect, PageHeader, PrintButton, Th, TYPE_LABEL } from "@/components/common";
import { reportSheet } from "@/lib/sheets";
import { ExportButton } from "@/components/ExportButton";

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
    if (period === "day" && day) range = dayRange(day);
    if (period === "month" && month) range = monthRange(month);
    return {
      warehouseId: wh === ALL ? 0 : Number(wh),
      departmentId: dept === ALL ? 0 : Number(dept),
      from: range?.from ?? "",
      to: range?.to ?? "",
    };
  }, [wh, dept, period, day, month]);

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
            { value: "month", label: "شهر" },
          ]}
        />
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
          <div className="grid grid-cols-5 gap-3">
            {counts.map((c) => (
              <Card key={c.type}>
                <CardContent className="pt-5">
                  <div className="text-sm text-muted-foreground">{COUNT_LABEL[c.type]}</div>
                  <div className="tabular mt-1 text-2xl font-bold">{c.count}</div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">الاستهلاك حسب القسم</CardTitle>
            </CardHeader>
            <CardContent>
              {report.consumption.length === 0 ? (
                <Empty>لا يوجد صرف في هذه الفترة</Empty>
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
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">التالف والهالك</CardTitle>
            </CardHeader>
            <CardContent>
              {report.waste.length === 0 ? (
                <Empty>لا يوجد تالف في هذه الفترة</Empty>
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
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
