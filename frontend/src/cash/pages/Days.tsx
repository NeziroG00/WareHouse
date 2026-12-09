import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { CalendarDays, ChevronDown, ChevronLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, errMsg, type DaySummary, type Session } from "@/cash/api";
import { dayRange, formatDay, localMonth, monthRange, weekdayName } from "@/cash/dates";
import { daySheet } from "@/cash/sheets";
import { useCashSettings } from "@/cash/settings";
import { Empty, PageHeader, PageSkeleton, PrintButton } from "@/components/common";
import { DiffBadge, Money, useMoneyText } from "@/cash/ui";
import { ExportButton } from "@/components/ExportButton";
import { SessionCard } from "@/cash/components/SessionCard";
import { useAppActions } from "@/lib/appActions";

export default function DaysPage() {
  const { settings } = useCashSettings();
  const fmt = useMoneyText();
  const [month, setMonth] = useState(localMonth());
  const [days, setDays] = useState<DaySummary[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loaded, setLoaded] = useState(false);
  const { openCashExpense } = useAppActions();
  const range = useMemo(() => monthRange(month), [month]);

  const loadDays = useCallback(async () => {
    if (!range) return;
    try {
      setDays(await api.sessions.days(range));
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoaded(true);
    }
  }, [range]);

  const loadDay = useCallback(async () => {
    const r = open ? dayRange(open) : null;
    if (!r) {
      setSessions([]);
      return;
    }
    try {
      setSessions(await api.sessions.day(r));
    } catch (e) {
      toast.error(errMsg(e));
    }
  }, [open]);

  useEffect(() => {
    void loadDays();
  }, [loadDays]);
  useEffect(() => {
    void loadDay();
  }, [loadDay]);
  useEffect(() => setOpen(null), [month]);

  const changed = () => {
    void loadDay();
    void loadDays();
  };

  return (
    <div>
      <PageHeader title="سجل الأيام">
        <Input type="month" dir="ltr" className="w-44" value={month} onChange={(e) => setMonth(e.target.value)} />
        {range && <ExportButton label="تصدير مصروفات الشهر" run={() => api.exports.expenses(range)} />}
      </PageHeader>

      {!loaded ? (
        <PageSkeleton variant="table" />
      ) : days.length === 0 ? (
        <Card>
          <Empty icon={CalendarDays} action={{ label: "تسجيل مصروف", onClick: openCashExpense }}>لا توجد جلسات في هذا الشهر</Empty>
        </Card>
      ) : (
        <div className="space-y-2">
          {days.map((d) => {
            const isOpen = open === d.date;
            return (
              <Card key={d.date} className="gap-0 p-0">
                <button
                  type="button"
                  className="flex w-full flex-wrap items-center gap-x-5 gap-y-1 px-4 py-3 text-start hover:bg-accent/50"
                  onClick={() => setOpen(isOpen ? null : d.date)}
                >
                  {isOpen ? <ChevronDown className="size-4" /> : <ChevronLeft className="size-4" />}
                  <span className="min-w-44 font-semibold">
                    {weekdayName(d.date)} <span dir="ltr">{formatDay(d.date, settings.dateDisplay)}</span>
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {d.sessionCount} {d.sessionCount === 1 ? "جلسة" : "جلسات"}
                    {d.hasOpen && " (منها مفتوحة)"}
                  </span>
                  <span className="text-sm">
                    المصروفات: <Money minor={d.expensesMinor} className="font-medium" />
                  </span>
                  {d.shortageMinor > 0 && <DiffBadge status="shortage" minor={-d.shortageMinor} />}
                  {d.surplusMinor > 0 && <DiffBadge status="surplus" minor={d.surplusMinor} />}
                  {d.correctionCount > 0 && (
                    <Badge variant="outline" className="border-orange-300 bg-orange-50 text-orange-800">
                      {d.correctionCount} تصحيح
                    </Badge>
                  )}
                </button>
                {isOpen && (
                  <div className="space-y-3 border-t bg-muted/20 p-4">
                    <div className="flex justify-end">
                      <PrintButton
                        size="sm"
                        label="طباعة هذا اليوم"
                        build={() => daySheet(d.date, sessions, fmt, settings.dateDisplay)}
                      />
                    </div>
                    {sessions.map((s) => (
                      <SessionCard key={s.id} session={s} onChanged={changed} />
                    ))}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
