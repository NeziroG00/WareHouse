import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Plus,
  Minus,
  CircleDollarSign,
  Wallet,
  Search,
  ChevronDown,
  ChevronUp,
  ReceiptText,
  Pencil,
} from "lucide-react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Panel,
  PanelHeader,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui";
import {
  ConfirmDialog,
  Empty,
  PageHeader,
  PageSkeleton,
  PrintButton,
  Th,
} from "@/components/common";
import {
  api,
  errMsg,
  type CustomerBalance,
  type CustomerBalanceEntry,
} from "@/cash/api";
import { customerSheet } from "@/cash/sheets";
import {
  CorrectedBadge,
  Money,
  StatCard,
  TimeText,
  toInput,
  useCashSettings,
  useMoneyText,
} from "@/cash/ui";

type AdjustKind = "increase" | "decrease" | "set";

const KIND_TEXT: Record<
  AdjustKind,
  { title: string; amountLabel: string; verb: string; done: string }
> = {
  increase: {
    title: "إضافة دَين",
    amountLabel: "قيمة الدَين",
    verb: "إضافة دَين",
    done: "تمت إضافة الدَين",
  },
  decrease: {
    title: "تسديد الباقي",
    amountLabel: "مبلغ التسديد",
    verb: "تسديد",
    done: "تم تسجيل تسديد الباقي",
  },
  set: {
    title: "ضبط رصيد الزبون",
    amountLabel: "الرصيد الجديد",
    verb: "ضبط",
    done: "تم ضبط رصيد الزبون",
  },
};

const isToday = (iso: string) => {
  const d = new Date(iso);
  const n = new Date();
  return (
    d.getFullYear() === n.getFullYear() &&
    d.getMonth() === n.getMonth() &&
    d.getDate() === n.getDate()
  );
};

/** عدد الأيام منذ أن صار الزبون مديناً بعد آخر مرة كان فيها رصيده صفراً؛ null إن لم يكن عليه باقي. */
function debtAgeDays(r: CustomerBalance): number | null {
  if (r.remainingMinor <= 0) return null;
  const chrono = [...r.entries].sort(
    (a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id,
  );
  let since: number | null = null;
  let prev = 0;
  for (const e of chrono) {
    if (prev <= 0 && e.remainingAfterMinor > 0)
      since = new Date(e.createdAt).getTime();
    prev = e.remainingAfterMinor;
  }
  if (since === null || Number.isNaN(since)) return null;
  return Math.floor((Date.now() - since) / 86400000);
}

/** المبلغ الفعلي للدَين بعد كل تصحيحاته. */
function effectiveDebt(
  customer: CustomerBalance,
  entry: CustomerBalanceEntry,
): number {
  const fixes = customer.entries.filter((x) => x.correctsEntryId === entry.id);
  return entry.deltaMinor + fixes.reduce((sum, x) => sum + x.deltaMinor, 0);
}

function entryLabel(e: CustomerBalanceEntry): string {
  if (e.kind === "correction") return "تصحيح";
  if (e.deltaMinor > 0) return "دَين";
  if (e.deltaMinor < 0)
    return e.drawerEffectMinor < 0 ? "تسليم من الدرج" : "تسديد";
  return "حركة";
}

export default function BalancesPage() {
  const [rows, setRows] = useState<CustomerBalance[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editId, setEditId] = useState(0);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [kind, setKind] = useState<AdjustKind>("increase");
  const [reason, setReason] = useState("");
  const [query, setQuery] = useState("");
  const [onlyOwing, setOnlyOwing] = useState(true);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [fix, setFix] = useState<{
    customer: CustomerBalance;
    entry: CustomerBalanceEntry;
  } | null>(null);
  const [fixAmount, setFixAmount] = useState("");
  const [fixReason, setFixReason] = useState("");
  const [fixConfirm, setFixConfirm] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows(await api.customerBalances.list());
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const { settings } = useCashSettings();
  const fmt = useMoneyText();

  // Ctrl+F ينقل التركيز إلى حقل البحث بدلاً من البحث في المتصفح
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        !(e.ctrlKey || e.metaKey) ||
        e.altKey ||
        e.shiftKey ||
        e.code !== "KeyF"
      )
        return;
      const el = document.getElementById(
        "balances-search",
      ) as HTMLInputElement | null;
      if (!el) return;
      e.preventDefault();
      el.focus();
      el.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const stats = useMemo(() => {
    const total = rows.reduce((sum, r) => sum + r.remainingMinor, 0);
    const owing = rows.filter((r) => r.remainingMinor > 0).length;
    let todayDebts = 0;
    let todayPaid = 0;
    for (const r of rows) {
      for (const e of r.entries) {
        if (!isToday(e.createdAt)) continue;
        if (e.deltaMinor > 0) todayDebts += e.deltaMinor;
        if (e.deltaMinor < 0) todayPaid -= e.deltaMinor;
      }
    }
    return { total, owing, todayDebts, todayPaid };
  }, [rows]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (onlyOwing && r.remainingMinor <= 0) return false;
      if (!q) return true;
      return (
        r.customerName.toLowerCase().includes(q) ||
        (r.customerPhone || "").toLowerCase().includes(q)
      );
    });
  }, [rows, query, onlyOwing]);

  const openDialog = (
    row: CustomerBalance | undefined,
    nextKind: AdjustKind,
  ) => {
    setEditId(row?.id ?? 0);
    setName(row?.customerName ?? "");
    setPhone(row?.customerPhone ?? "");
    setAmount("");
    setKind(nextKind);
    setReason("");
    setOpen(true);
  };

  const submit = async () => {
    setBusy(true);
    try {
      await api.customerBalances.adjust({
        id: editId,
        customerName: name,
        customerPhone: phone,
        amount,
        kind,
        reason,
      });
      toast.success(KIND_TEXT[kind].done);
      setConfirm(false);
      setOpen(false);
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const info = KIND_TEXT[kind];

  return (
    <div>
      <PageHeader title="أرصدة الباقي">
        <Button
          className="bg-emerald-700 hover:bg-emerald-800"
          onClick={() => openDialog(undefined, "increase")}
        >
          <Plus className="size-4" /> زبون / دَين جديد
        </Button>
      </PageHeader>

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="إجمالي الباقي عند الزبائن">
          <Money minor={stats.total} />
        </StatCard>
        <StatCard label="زبائن عليهم باقي">
          <span className="tabular">
            {stats.owing}{" "}
            <span className="text-sm text-muted-foreground">
              من {rows.length}
            </span>
          </span>
        </StatCard>
        <StatCard label="دَين مسجّل اليوم">
          <Money minor={stats.todayDebts} />
        </StatCard>
        <StatCard label="مُسلَّم اليوم">
          <Money minor={stats.todayPaid} />
        </StatCard>
      </div>

      <Panel>
        <PanelHeader
          title="أرصدة الباقي"
          description="كل حركة تُحفظ ولا تُحذف. اضغط على الزبون لعرض سجل حركاته."
          trailing={
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  id="balances-search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="بحث بالاسم أو الهاتف"
                  className="h-8 w-56 ps-8"
                />
              </div>
              <Button
                size="sm"
                variant={onlyOwing ? "default" : "outline"}
                aria-pressed={onlyOwing}
                onClick={() => setOnlyOwing((v) => !v)}
              >
                عليهم باقي فقط
              </Button>
            </div>
          }
        />
        <div className="p-2">
          {!loaded ? (
            <PageSkeleton variant="table" />
          ) : rows.length === 0 ? (
            <Empty icon={Wallet}>لا توجد أرصدة باقي مسجلة.</Empty>
          ) : visible.length === 0 ? (
            <Empty icon={Search}>لا يوجد زبون يطابق البحث أو الفلتر.</Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <Th>الزبون</Th>
                  <Th>رقم الهاتف</Th>
                  <Th>الباقي</Th>
                  <Th>آخر تحديث</Th>
                  <Th />
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((r) => {
                  const isOpen = expanded === r.id;
                  const age = debtAgeDays(r);
                  return (
                    <Fragment key={r.id}>
                      <TableRow
                        className="cursor-pointer"
                        onClick={() => setExpanded(isOpen ? null : r.id)}
                      >
                        <TableCell className="font-medium">
                          <span className="inline-flex items-center gap-1.5">
                            {isOpen ? (
                              <ChevronUp className="size-3.5 text-muted-foreground" />
                            ) : (
                              <ChevronDown className="size-3.5 text-muted-foreground" />
                            )}
                            {r.customerName}
                          </span>
                        </TableCell>
                        <TableCell
                          dir="ltr"
                          className="text-end text-muted-foreground"
                        >
                          {r.customerPhone || "—"}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`rounded-md border px-2 py-1 font-semibold ${
                              r.remainingMinor > 0
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                : "border-muted bg-muted/40 text-muted-foreground"
                            }`}
                          >
                            <Money minor={r.remainingMinor} />
                          </span>
                          {age !== null && (
                            <span
                              className={`ms-2 text-xs ${age > 30 ? "font-semibold text-amber-700" : "text-muted-foreground"}`}
                            >
                              منذ {age} يوم
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          <TimeText iso={r.updatedAt} />
                        </TableCell>
                        <TableCell onClick={(e) => e.stopPropagation()}>
                          <div className="flex justify-end gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              className="text-emerald-700"
                              disabled={r.remainingMinor <= 0}
                              onClick={() => openDialog(r, "decrease")}
                            >
                              <Minus className="size-3.5" /> تسديد
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => openDialog(r, "increase")}
                            >
                              <Plus className="size-3.5" /> إضافة دَين
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => openDialog(r, "set")}
                            >
                              <CircleDollarSign className="size-3.5" /> ضبط
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                      {isOpen && (
                        <TableRow>
                          <TableCell colSpan={5} className="bg-muted/30">
                            <div className="mb-2 flex justify-end">
                              <PrintButton
                                build={() =>
                                  customerSheet(r, fmt, settings.dateDisplay)
                                }
                                label="كشف حساب للطباعة"
                              />
                            </div>
                            {r.entries.length === 0 ? (
                              <div className="py-2 text-sm text-muted-foreground">
                                لا توجد حركات بعد.
                              </div>
                            ) : (
                              <div className="max-h-64 space-y-1 overflow-y-auto py-1">
                                {r.entries.map((e) => (
                                  <div
                                    key={e.id}
                                    className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-background px-3 py-1.5 text-sm"
                                  >
                                    <TimeText iso={e.createdAt} />
                                    <span
                                      className={`font-semibold tabular ${
                                        e.deltaMinor < 0
                                          ? "text-emerald-700"
                                          : e.deltaMinor > 0
                                            ? "text-amber-700"
                                            : ""
                                      }`}
                                    >
                                      {entryLabel(e)}{" "}
                                      <Money minor={Math.abs(e.deltaMinor)} />
                                    </span>
                                    <span className="text-muted-foreground">
                                      الباقي بعدها:{" "}
                                      <Money minor={e.remainingAfterMinor} />
                                    </span>
                                    {e.sessionId > 0 && (
                                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                        <ReceiptText className="size-3" /> جلسة
                                        #{e.sessionId}
                                      </span>
                                    )}
                                    {e.reason && (
                                      <span className="text-muted-foreground">
                                        — {e.reason}
                                      </span>
                                    )}
                                    {e.corrected && <CorrectedBadge />}
                                    {e.kind === "increase" && (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-6 px-2 text-xs"
                                        onClick={() => {
                                          setFix({ customer: r, entry: e });
                                          setFixAmount(
                                            toInput(
                                              effectiveDebt(r, e),
                                              settings.minorDigits,
                                            ),
                                          );
                                          setFixReason("");
                                        }}
                                      >
                                        <Pencil className="size-3" /> تصحيح
                                      </Button>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      </Panel>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editId ? info.title : "زبون / دَين جديد"}
            </DialogTitle>
            <DialogDescription>
              تُحفظ كل حركة رصيد ولا يمكن حذفها.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>اسم الزبون</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="اسم الزبون"
                disabled={editId > 0}
              />
            </div>
            <div className="space-y-1.5">
              <Label>رقم الهاتف (اختياري)</Label>
              <Input
                dir="ltr"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="09..."
                disabled={editId > 0}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{info.amountLabel}</Label>
              <Input
                dir="ltr"
                inputMode="decimal"
                className="tabular text-start"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
              />
            </div>
            {editId > 0 && (
              <div className="flex gap-1 rounded-lg border bg-muted/40 p-1">
                {(["increase", "decrease", "set"] as AdjustKind[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    aria-pressed={kind === k}
                    onClick={() => setKind(k)}
                    className={`flex-1 rounded-md px-2 py-1 text-sm ${
                      kind === k
                        ? "bg-background font-semibold shadow-sm"
                        : "text-muted-foreground"
                    }`}
                  >
                    {KIND_TEXT[k].verb}
                  </button>
                ))}
              </div>
            )}
            <div className="space-y-1.5">
              <Label>السبب (اختياري)</Label>
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="مثال: بضاعة من المطبخ"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button
              className="bg-emerald-700 hover:bg-emerald-800"
              disabled={busy || !name.trim() || !amount.trim()}
              onClick={() => setConfirm(true)}
            >
              متابعة
            </Button>
            <Button variant="outline" onClick={() => setOpen(false)}>
              إلغاء
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!fix} onOpenChange={(v) => !v && setFix(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>تصحيح دَين الزبون</DialogTitle>
            <DialogDescription>
              يُصحَّح مبلغ الدَين دون حذفه، ويظهر التغيير في الذمم وفي الجلسة
              معاً. الأصل يبقى محفوظاً في السجل.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>الزبون</Label>
              <div className="text-sm">{fix?.customer.customerName}</div>
            </div>
            <div className="space-y-1.5">
              <Label>المبلغ الصحيح ({settings.currencyLabel})</Label>
              <Input
                dir="ltr"
                inputMode="decimal"
                className="tabular text-start"
                value={fixAmount}
                onChange={(e) => setFixAmount(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>سبب التصحيح (مطلوب)</Label>
              <Input
                value={fixReason}
                onChange={(e) => setFixReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button
              disabled={busy || !fixAmount.trim() || !fixReason.trim()}
              onClick={() => setFixConfirm(true)}
            >
              حفظ التصحيح
            </Button>
            <Button variant="outline" onClick={() => setFix(null)}>
              إلغاء
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={fixConfirm}
        onOpenChange={setFixConfirm}
        title="تأكيد تصحيح الدَين"
        description={`هل تريد تغيير الدَين إلى ${fixAmount || "0"} للزبون «${fix?.customer.customerName ?? ""}»؟`}
        confirmLabel="تأكيد التصحيح"
        busy={busy}
        onConfirm={async () => {
          if (!fix) return;
          setBusy(true);
          try {
            await api.customerBalances.correctDebt({
              entryId: fix.entry.id,
              amount: fixAmount,
              reason: fixReason,
            });
            toast.success("تم تصحيح الدَين");
            setFixConfirm(false);
            setFix(null);
            await load();
          } catch (e) {
            toast.error(errMsg(e));
          } finally {
            setBusy(false);
          }
        }}
      />

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="تأكيد حركة الباقي"
        description={`هل تريد ${info.verb} مبلغ ${amount || "0"} للزبون «${name || "المحدد"}»؟`}
        confirmLabel="تأكيد وحفظ الرصيد"
        busy={busy}
        onConfirm={submit}
      />
    </div>
  );
}
