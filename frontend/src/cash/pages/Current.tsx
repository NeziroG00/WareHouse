import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Lock, Plus } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { api, errMsg, type CustomerBalance, type Session } from "@/cash/api";
import { ConfirmDialog, DateText, PageHeader, PageSkeleton } from "@/components/common";
import { DiffBadge, Money, StatCard } from "@/cash/ui";
import { SessionCard, sessionTitle } from "@/cash/components/SessionCard";

export default function CurrentPage({
  onAdd,
  onClose,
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
  const [balances, setBalances] = useState<CustomerBalance[]>([]);

  const load = useCallback(async () => {
    try {
      const [cur, lc, bal] = await Promise.all([
        api.sessions.current(),
        api.sessions.lastClosed(),
        api.customerBalances.list().catch(() => [] as CustomerBalance[]),
      ]);
      setSession(cur);
      setLast(lc);
      setBalances(bal);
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

  // حركات الباقي المسجّلة داخل هذه الجلسة فقط
  const debt = useMemo(() => {
    let moves = 0;
    let paidOut = 0;
    let newDebt = 0;
    if (!session) return { moves, paidOut, newDebt };
    for (const b of balances) {
      for (const e of b.entries) {
        if (e.sessionId !== session.id) continue;
        moves++;
        if (e.kind === "increase" && b.direction === "customer_owes") newDebt += e.deltaMinor;
        if (e.drawerEffectMinor < 0) paidOut -= e.drawerEffectMinor;
      }
    }
    return { moves, paidOut, newDebt };
  }, [balances, session]);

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
      </PageHeader>

      {!loaded ? (
        <PageSkeleton variant="cards-table" />
      ) : session ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatCard tone="bad" label="مجموع مصروفات الجلسة">
              <Money minor={session.expensesMinor} />
            </StatCard>
            <StatCard label="عدد المصروفات">
              <span className="tabular">{session.expenseCount}</span>
            </StatCard>
            <StatCard label="حركات الباقي في الجلسة">
              <span className="tabular">{debt.moves}</span>
            </StatCard>
            <StatCard tone="good" label="دَين جديد على الزبائن في الجلسة">
              <Money minor={debt.newDebt} />
            </StatCard>
            <StatCard tone="bad" label="تسليم باقي من الدرج">
              <Money minor={debt.paidOut} />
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
