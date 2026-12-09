import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Lock, Plus, CircleDollarSign } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api, errMsg, type Session } from "@/cash/api";
import { DateText, PageHeader, PageSkeleton } from "@/components/common";
import { DiffBadge, Money, StatCard } from "@/cash/ui";
import { SessionCard, sessionTitle } from "@/cash/components/SessionCard";
import { ConfirmDialog } from "@/components/ConfirmDialog";

export default function CurrentPage({
  onAdd,
  onClose,
  onBalances,
  version,
}: {
  onAdd: () => void;
  onClose: () => void;
  onBalances: () => void;
  version: number;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [last, setLast] = useState<Session | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [startConfirm, setStartConfirm] = useState(false);

  const load = useCallback(async () => {
    try {
      const [cur, lc] = await Promise.all([
        api.sessions.current(),
        api.sessions.lastClosed(),
      ]);
      setSession(cur);
      setLast(lc);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoaded(true);
    }
  }, []);

  // version يتغيّر بعد أي تسجيل أو إغلاق من النوافذ العامة
  useEffect(() => {
    void load();
  }, [load, version]);

  const start = async () => {
    try {
      await api.sessions.start("");
      setStartConfirm(false);
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <div>
      <PageHeader title="الجلسة الحالية">
        <Button onClick={onAdd} title="Ctrl+N">
          <Plus className="size-4" />
          تسجيل مصروف
        </Button>
        <Button variant="outline" onClick={onClose} title="Ctrl+E">
          <Lock className="size-4" />
          إغلاق الجلسة
        </Button>
        <Button
          className="bg-emerald-700 text-white hover:bg-emerald-800"
          onClick={onBalances}
        >
          <CircleDollarSign className="size-4" />
          أرصدة الباقي
        </Button>
      </PageHeader>

      {!loaded ? (
        <PageSkeleton variant="cards-table" />
      ) : session ? (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            <StatCard label="مجموع مصروفات الجلسة">
              <Money minor={session.expensesMinor} />
            </StatCard>
            <StatCard label="عدد العمليات">
              <span className="tabular">{session.expenseCount}</span>
            </StatCard>
            <StatCard label="بدأت">
              <span className="text-base">
                <DateText iso={session.openedAt} />
              </span>
            </StatCard>
          </div>
          <SessionCard session={session} onChanged={load} />
        </div>
      ) : (
        <Card className="items-center gap-3 py-10 text-center">
          <p className="text-muted-foreground">لا توجد جلسة مفتوحة الآن.</p>
          <p className="max-w-md text-sm text-muted-foreground">
            تبدأ الجلسة تلقائياً عند تسجيل أول مصروف، ويمكنك أيضاً بدؤها الآن.
          </p>
          <div className="flex gap-2 px-8 pt-4">
            <Button onClick={onAdd}>
              <Plus className="size-4" />
              تسجيل مصروف
            </Button>
            <Button variant="outline" onClick={() => setStartConfirm(true)}>
              بدء جلسة فارغة
            </Button>
          </div>
        </Card>
      )}

      {last && (
        <Card className="mt-5 gap-2 p-4">
          <div className="text-sm font-semibold">آخر إغلاق</div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <span>{sessionTitle(last)}</span>
            <span className="text-muted-foreground">
              <DateText iso={last.closedAt} />
            </span>
            <span>
              المصروفات: <Money minor={last.expensesMinor} />
            </span>
            {last.closing && (
              <DiffBadge
                status={last.closing.status}
                minor={last.closing.diffMinor}
              />
            )}
            {last.closing?.shortageReason && (
              <span className="text-muted-foreground">
                السبب: {last.closing.shortageReason}
              </span>
            )}
          </div>
        </Card>
      )}

      <ConfirmDialog
        open={startConfirm}
        onOpenChange={setStartConfirm}
        title="تأكيد بدء الجلسة"
        description="هل تريد بدء جلسة صندوق فارغة؟"
        confirmLabel="تأكيد وبدء الجلسة"
        onConfirm={() => {
          void start();
        }}
      />
    </div>
  );
}
