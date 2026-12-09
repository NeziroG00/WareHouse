import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, errMsg, type Correction } from "@/cash/api";
import { localMonth, monthRange } from "@/cash/dates";
import { correctionsSheet } from "@/cash/sheets";
import { useCashSettings } from "@/cash/settings";
import { DateText, Empty, FilterSelect, PageHeader, PageSkeleton, PrintButton } from "@/components/common";
import { useMoneyText } from "@/cash/ui";
import { CorrectionChanges } from "@/cash/components/CorrectionView";
import { ExportButton } from "@/components/ExportButton";
import { sessionTitle } from "@/cash/components/SessionCard";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { History } from "lucide-react";

const PAGE = 30;
const ALL = "all";

export default function CorrectionsPage() {
  const { settings } = useCashSettings();
  const fmt = useMoneyText();
  const [entity, setEntity] = useState(ALL);
  const [period, setPeriod] = useState("all"); // all | month
  const [month, setMonth] = useState(localMonth());
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<Correction[]>([]);
  const [total, setTotal] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => setOffset(0), [entity, period, month]);

  const range = useMemo(() => {
    const r = period === "month" ? monthRange(month) : null;
    return { from: r?.from ?? "", to: r?.to ?? "" };
  }, [period, month]);

  const load = useCallback(async () => {
    try {
      const p = await api.corrections.list({ ...range, entity: entity === ALL ? "" : entity, limit: PAGE, offset });
      setRows(p.rows);
      setTotal(p.total);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoaded(true);
    }
  }, [range, entity, offset]);

  useEffect(() => {
    void load();
  }, [load]);

  const pages = Math.max(1, Math.ceil(total / PAGE));
  const page = Math.floor(offset / PAGE) + 1;
  const subtitle = period === "month" ? `شهر ${month}` : "كل الفترات";

  return (
    <div>
      <PageHeader title="سجل التصحيحات">
        <PrintButton
          build={async () => {
            const all = await api.corrections.list({ ...range, entity: entity === ALL ? "" : entity, limit: 500, offset: 0 });
            return correctionsSheet(all.rows, subtitle, fmt, settings.dateDisplay);
          }}
        />
        <ExportButton run={() => api.exports.corrections(range)} />
      </PageHeader>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <FilterSelect
          value={entity}
          onChange={setEntity}
          options={[
            { value: ALL, label: "كل الأنواع" },
            { value: "expense", label: "تصحيح مصروفات" },
            { value: "closing", label: "تصحيح إغلاقات" },
          ]}
        />
        <FilterSelect
          className="w-36"
          value={period}
          onChange={setPeriod}
          options={[
            { value: "all", label: "كل الفترات" },
            { value: "month", label: "شهر" },
          ]}
        />
        {period === "month" && (
          <Input type="month" dir="ltr" className="w-44" value={month} onChange={(e) => setMonth(e.target.value)} />
        )}
      </div>

      {!loaded ? (
        <PageSkeleton variant="table" />
      ) : rows.length === 0 ? (
        <Card>
          <Empty icon={History}>لا توجد تصحيحات</Empty>
        </Card>
      ) : (
        <div className="space-y-2">
          {rows.map((c) => (
            <Panel key={c.id}>
              <PanelHeader
                title={
                  <Badge variant="outline" className="border-orange-300 bg-orange-50 text-orange-800">
                    {c.entity === "expense" ? "تصحيح مصروف" : "تصحيح إغلاق"}
                  </Badge>
                }
                description={sessionTitle({ id: c.sessionId, label: c.sessionLabel })}
                trailing={<DateText iso={c.createdAt} />}
              />
              <div className="space-y-2 p-4">
                <CorrectionChanges c={c} />
                <div className="text-sm">
                  <span className="text-muted-foreground">السبب: </span>
                  {c.reason}
                </div>
              </div>
            </Panel>
          ))}
        </div>
      )}

      {loaded && (
        <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
          <span className="tabular">إجمالي التصحيحات: {total}</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>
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
      )}
    </div>
  );
}
