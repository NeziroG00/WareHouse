import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { BarChart3 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { api, errMsg, type ReportData } from "@/cash/api";
import { dayRange, formatDay, localMonth, monthRange, weekdayName } from "@/cash/dates";
import { reportSheet } from "@/cash/sheets";
import { useCashSettings } from "@/cash/settings";
import { DateText, Empty, FilterSelect, PageHeader, PageSkeleton, PrintButton, Th } from "@/components/common";
import { DiffBadge, Money, StatCard, useMoneyText } from "@/cash/ui";
import { ExportButton } from "@/components/ExportButton";

export default function ReportsPage() {
  const { settings } = useCashSettings();
  const fmt = useMoneyText();
  const [mode, setMode] = useState("month"); // month | range
  const [month, setMonth] = useState(localMonth());
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState<ReportData | null>(null);
  const [loaded, setLoaded] = useState(false);

  const range = useMemo(() => {
    if (mode === "month") return monthRange(month);
    return { from: from ? (dayRange(from)?.from ?? "") : "", to: to ? (dayRange(to)?.to ?? "") : "" };
  }, [mode, month, from, to]);

  useEffect(() => {
    if (!range) return;
    api.reports
      .get(range)
      .then(setData)
      .catch((e) => toast.error(errMsg(e)))
      .finally(() => setLoaded(true));
  }, [range]);

  const subtitle =
    mode === "month"
      ? `شهر ${month}`
      : `${from ? `من ${from}` : "من البداية"} ${to ? `إلى ${to}` : "إلى الآن"}`;

  return (
    <div>
      <PageHeader title="التقارير">
        {data && range && (
          <>
            <PrintButton build={() => reportSheet(data, subtitle, fmt, settings.dateDisplay)} />
            <ExportButton run={() => api.exports.report(range)} />
          </>
        )}
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <FilterSelect
          className="w-36"
          value={mode}
          onChange={setMode}
          options={[
            { value: "month", label: "شهر" },
            { value: "range", label: "فترة محددة" },
          ]}
        />
        {mode === "month" ? (
          <Input type="month" dir="ltr" className="w-44" value={month} onChange={(e) => setMonth(e.target.value)} />
        ) : (
          <>
            <span className="text-sm text-muted-foreground">من</span>
            <Input type="date" dir="ltr" className="w-44" value={from} onChange={(e) => setFrom(e.target.value)} />
            <span className="text-sm text-muted-foreground">إلى</span>
            <Input type="date" dir="ltr" className="w-44" value={to} onChange={(e) => setTo(e.target.value)} />
          </>
        )}
      </div>

      {!loaded ? (
        <PageSkeleton variant="cards-table" />
      ) : data && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <StatCard label="عدد الجلسات">
              <span className="tabular">{data.totals.sessions}</span>
            </StatCard>
            <StatCard label="مصروفات الصندوق">
              <Money minor={data.totals.expensesMinor} />
            </StatCard>
            <StatCard label="مجموع العجز" tone={data.totals.shortageMinor > 0 ? "bad" : undefined}>
              <Money minor={data.totals.shortageMinor} />
            </StatCard>
            <StatCard label="مجموع الزيادة" tone={data.totals.surplusMinor > 0 ? "warn" : undefined}>
              <Money minor={data.totals.surplusMinor} />
            </StatCard>
            <StatCard label="عدد التصحيحات">
              <span className="tabular">{data.totals.corrections}</span>
            </StatCard>
          </div>

          <Card className="p-2">
            <h2 className="px-2 pt-2 font-semibold">ملخص الأيام</h2>
            {data.days.length === 0 ? (
              <Empty icon={BarChart3}>لا توجد جلسات في هذه الفترة</Empty>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <Th>اليوم</Th>
                    <Th>الجلسات</Th>
                    <Th>المصروفات</Th>
                    <Th>العجز</Th>
                    <Th>الزيادة</Th>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.days.map((d) => (
                    <TableRow key={d.date}>
                      <TableCell>
                        {weekdayName(d.date)} <span dir="ltr">{formatDay(d.date, settings.dateDisplay)}</span>
                      </TableCell>
                      <TableCell className="tabular">{d.sessionCount}</TableCell>
                      <TableCell>
                        <Money minor={d.expensesMinor} />
                      </TableCell>
                      <TableCell>{d.shortageMinor ? <DiffBadge status="shortage" minor={-d.shortageMinor} /> : "—"}</TableCell>
                      <TableCell>{d.surplusMinor ? <DiffBadge status="surplus" minor={d.surplusMinor} /> : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Card>

          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="p-2">
              <h2 className="px-2 pt-2 font-semibold">المصروفات حسب الغرض</h2>
              {data.purposes.length === 0 ? (
                <Empty icon={BarChart3}>لا توجد مصروفات</Empty>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <Th>الغرض</Th>
                      <Th>العدد</Th>
                      <Th>الإجمالي</Th>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.purposes.map((p) => (
                      <TableRow key={p.purpose}>
                        <TableCell>{p.purpose}</TableCell>
                        <TableCell className="tabular">{p.count}</TableCell>
                        <TableCell>
                          <Money minor={p.totalMinor} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>

            <Card className="p-2">
              <h2 className="px-2 pt-2 font-semibold">فروقات الإغلاق وأسبابها</h2>
              {data.diffs.length === 0 ? (
                <Empty icon={BarChart3}>لا توجد فروقات في هذه الفترة</Empty>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <Th>التاريخ</Th>
                      <Th>الفرق</Th>
                      <Th>السبب</Th>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.diffs.map((d) => (
                      <TableRow key={d.sessionId}>
                        <TableCell>
                          <DateText iso={d.at} />
                        </TableCell>
                        <TableCell>
                          <DiffBadge status={d.status} minor={d.diffMinor} />
                        </TableCell>
                        <TableCell className="text-muted-foreground">{d.reason || "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
