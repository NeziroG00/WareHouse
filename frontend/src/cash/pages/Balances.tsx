import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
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
import { ConfirmDialog, Empty, PageHeader, PageSkeleton, PrintButton, Th } from "@/components/common";
import { api, errMsg, type CustomerBalance, type CustomerBalanceEntry } from "@/cash/api";
import { balancesSheet, customerSheet } from "@/cash/sheets";
import { trace } from "@/lib/trace";
import { directionLabel, type BalanceDirection } from "@/cash/movements";
import { loadBalancesOnlyOpen, saveBalancesOnlyOpen } from "@/lib/prefs";
import { MovementBadge } from "@/cash/components/MovementBadge";
import { CorrectedBadge, Money, StatCard, TimeText, toInput, useCashSettings, useMoneyText } from "@/cash/ui";

type AdjustKind = "increase" | "decrease" | "set";

/** طلب «حساب جديد» من خارج الصفحة (الاختصار أو الشريط الجانبي): يُنفَّذ فوراً إن كانت الصفحة مفتوحة، وإلا عند فتحها. */
let pendingNewAccount = false;
let newAccountListener: (() => void) | null = null;
export function requestNewAccount() {
  if (newAccountListener) newAccountListener();
  else pendingNewAccount = true;
}

/** نصوص الإجراء تختلف حسب الاتجاه: الدَين على الزبون عكس الباقي للزبون. */
function actionText(dir: BalanceDirection, kind: AdjustKind) {
  if (dir === "customer_owes") {
    return {
      increase: { title: "إضافة دَين على الزبون", amountLabel: "قيمة الدَين", verb: "إضافة دَين", done: "تمت إضافة الدَين" },
      decrease: {
        title: "استلام تسديد من الزبون",
        amountLabel: "المبلغ المستلم",
        verb: "استلام تسديد",
        done: "تم تسجيل استلام التسديد",
      },
      set: { title: "ضبط الدَين على الزبون", amountLabel: "الدَين الجديد", verb: "ضبط", done: "تم ضبط الدَين" },
    }[kind];
  }
  return {
    increase: { title: "زيادة الباقي للزبون", amountLabel: "قيمة الزيادة", verb: "زيادة الباقي", done: "تمت زيادة الباقي" },
    decrease: {
      title: "تسليم الباقي للزبون",
      amountLabel: "مبلغ التسليم",
      verb: "تسليم الباقي",
      done: "تم تسجيل تسليم الباقي",
    },
    set: { title: "ضبط الباقي للزبون", amountLabel: "الباقي الجديد", verb: "ضبط", done: "تم ضبط الباقي" },
  }[kind];
}

const isToday = (iso: string) => {
  const d = new Date(iso);
  const n = new Date();
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
};

/** عدد الأيام منذ أن صار على الزبون مبلغ بعد آخر مرة كان فيها الرصيد صفراً؛ null إن لم يكن هناك رصيد مفتوح. */
function debtAgeDays(r: CustomerBalance): number | null {
  if (r.remainingMinor <= 0) return null;
  const chrono = [...r.entries].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id);
  let since: number | null = null;
  let prev = 0;
  for (const e of chrono) {
    if (prev <= 0 && e.remainingAfterMinor > 0) since = new Date(e.createdAt).getTime();
    prev = e.remainingAfterMinor;
  }
  if (since === null || Number.isNaN(since)) return null;
  return Math.floor((Date.now() - since) / 86400000);
}

/** المبلغ الفعلي للحركة بعد كل تصحيحاتها، موجباً دائماً. */
function effectiveAmount(customer: CustomerBalance, entry: CustomerBalanceEntry): number {
  const fixes = customer.entries.filter((x) => x.correctsEntryId === entry.id);
  const total = entry.deltaMinor + fixes.reduce((sum, x) => sum + x.deltaMinor, 0);
  return entry.deltaMinor < 0 ? -total : total;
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
  const [dir, setDir] = useState<BalanceDirection>("owed_to_customer");
  const [amount, setAmount] = useState("");
  const [kind, setKind] = useState<AdjustKind>("increase");
  const [method, setMethod] = useState<"drawer" | "outside">("drawer");
  const [reason, setReason] = useState("");
  const [query, setQuery] = useState("");
  const [onlyOwing, setOnlyOwing] = useState(true);

  // استعادة حالة فلتر «المفتوحة فقط» المحفوظة عند فتح الصفحة
  useEffect(() => {
    void loadBalancesOnlyOpen().then(setOnlyOwing).catch(() => undefined);
  }, []);

  const toggleOnlyOwing = () => {
    const next = !onlyOwing;
    setOnlyOwing(next);
    void saveBalancesOnlyOpen(next).catch((e) => toast.error(errMsg(e)));
  };
  const [expanded, setExpanded] = useState<number | null>(null);
  const [fix, setFix] = useState<{ customer: CustomerBalance; entry: CustomerBalanceEntry } | null>(null);
  const [fixAmount, setFixAmount] = useState("");
  const [fixReason, setFixReason] = useState("");
  const [fixConfirm, setFixConfirm] = useState(false);
  const [ask, setAsk] = useState(false);
  const [flip, setFlip] = useState<CustomerBalance | null>(null);
  const [renameOf, setRenameOf] = useState<CustomerBalance | null>(null);
  const [renameTo, setRenameTo] = useState("");
  const [renaming, setRenaming] = useState(false);
  const openRename = (r: CustomerBalance) => {
    setRenameOf(r);
    setRenameTo(r.customerName);
  };
  const saveRename = async () => {
    if (!renameOf) return;
    const name = renameTo.trim();
    if (!name || name === renameOf.customerName.trim()) {
      setRenameOf(null);
      return;
    }
    setRenaming(true);
    try {
      await api.customerBalances.renameAccount({ id: renameOf.id, name });
      toast.success("تم تغيير الاسم");
      setRenameOf(null);
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setRenaming(false);
    }
  };
  const [flipBusy, setFlipBusy] = useState(false);
  const [useSess, setUseSess] = useState(false);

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
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.code !== "KeyF") return;
      const el = document.getElementById("balances-search") as HTMLInputElement | null;
      if (!el) return;
      e.preventDefault();
      el.focus();
      el.select();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const stats = useMemo(() => {
    let owedByCustomers = 0;
    let owedToCustomers = 0;
    let openAccounts = 0;
    let todayMoves = 0;
    for (const r of rows) {
      if (r.direction === "customer_owes") owedByCustomers += r.remainingMinor;
      else owedToCustomers += r.remainingMinor;
      if (r.remainingMinor > 0) openAccounts++;
      todayMoves += r.entries.filter((e) => isToday(e.createdAt)).length;
    }
    const overdue = rows.filter((r) => (debtAgeDays(r) ?? 0) > 30).length;
    return { owedByCustomers, owedToCustomers, openAccounts, todayMoves, overdue };
  }, [rows]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((r) => {
      if (onlyOwing && r.remainingMinor <= 0) return false;
      if (!q) return true;
      return r.customerName.toLowerCase().includes(q) || (r.customerPhone || "").toLowerCase().includes(q);
    });
  }, [rows, query, onlyOwing]);

  const openDialog = (row: CustomerBalance | undefined, nextKind: AdjustKind, nextDir?: BalanceDirection) => {
    trace("balances", "open-dialog", { kind: nextKind, existing: !!row });
    setEditId(row?.id ?? 0);
    setName(row?.customerName ?? "");
    setPhone(row?.customerPhone ?? "");
    setDir((row?.direction as BalanceDirection) ?? nextDir ?? "customer_owes");
    setAmount("");
    setKind(nextKind);
    setMethod("drawer");
    setReason("");
    setOpen(true);
  };

  // تسجيل مستمع طلب الحساب الجديد (وتنفيذ الطلب المعلّق إن وُجد)
  const openNewRef = useRef<() => void>(() => {});
  openNewRef.current = () => openDialog(undefined, "increase");
  useEffect(() => {
    const run = () => openNewRef.current();
    newAccountListener = run;
    if (pendingNewAccount) {
      pendingNewAccount = false;
      run();
    }
    return () => {
      if (newAccountListener === run) newAccountListener = null;
    };
  }, []);

  const info = actionText(dir, kind);

  const submit = async () => {
    setBusy(true);
    try {
      await api.customerBalances.adjust({
        id: editId,
        customerName: name,
        customerPhone: phone,
        amount,
        kind,
        method: kind === "decrease" ? method : undefined,
        useSession: useSess,
        direction: dir,
        reason,
      });
      toast.success(info.done);
      setConfirm(false);
      setOpen(false);
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const submitFix = async () => {
    if (!fix) return;
    setBusy(true);
    try {
      const payload = { entryId: fix.entry.id, amount: fixAmount, reason: fixReason };
      // الزيادة تُصحَّح كدَين، والحركة النقدية من جلسة تُصحَّح كتسديد
      if (fix.entry.kind === "increase") await api.customerBalances.correctDebt(payload);
      else await api.customerBalances.correctPayout(payload);
      toast.success("تم تصحيح الحركة وحُفظ المبلغ السابق");
      setFixConfirm(false);
      setFix(null);
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const canFix = (e: CustomerBalanceEntry) => e.kind === "increase" || (e.kind === "decrease" && e.sessionId > 0);

  return (
    <div>
      <PageHeader title="الذمم">
        <Button title="Ctrl+D" onClick={() => openDialog(undefined, "increase")}>
          <Plus className="size-4" /> حساب جديد
          <kbd dir="ltr" className="ms-1 rounded bg-white/20 px-1.5 py-0.5 text-xs">Ctrl+D</kbd>
        </Button>
      </PageHeader>

      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard tone="good" label="دَين على الزبائن (يدفعون لنا)">
          <Money minor={stats.owedByCustomers} />
        </StatCard>
        <StatCard tone="warn" label="باقي للزبائن (ندفع لهم)">
          <Money minor={stats.owedToCustomers} />
        </StatCard>
        <StatCard label="حسابات مفتوحة">
          <span className="tabular">{stats.openAccounts}</span>
        </StatCard>
        <StatCard tone="bad" label="حسابات متأخرة (أكثر من 30 يوماً)">
          <span className="tabular">{stats.overdue}</span>
        </StatCard>
        <StatCard label="حركات اليوم">
          <span className="tabular">{stats.todayMoves}</span>
        </StatCard>
      </div>

      <Panel>
        <PanelHeader
          title="الحسابات"
          description="كل حركة تُحفظ ولا تُحذف، ويُصحَّح الخطأ بحركة تصحيح. اضغط على الزبون لعرض سجل حركاته."
          trailing={
            <div className="flex flex-wrap items-center gap-2">
              <PrintButton
                size="sm"
                label="طباعة الكشف"
                build={() => balancesSheet(rows, fmt, settings.dateDisplay)}
              />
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
                onClick={toggleOnlyOwing}
              >
                المفتوحة فقط
              </Button>
            </div>
          }
        />
        <div className="p-2">
          {!loaded ? (
            <PageSkeleton variant="table" />
          ) : rows.length === 0 ? (
            <Empty icon={Wallet}>لا توجد حسابات مسجلة.</Empty>
          ) : visible.length === 0 ? (
            <Empty icon={Search}>لا يوجد زبون يطابق البحث أو الفلتر.</Empty>
          ) : (
            <Table stickyHeader>
              <TableHeader>
                <TableRow>
                  <Th>الزبون</Th>
                  <Th>رقم الهاتف</Th>
                  <Th>الرصيد</Th>
                  <Th>آخر تحديث</Th>
                  <Th />
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((r) => {
                  const isOpen = expanded === r.id;
                  const age = debtAgeDays(r);
                  const owesUs = r.direction === "customer_owes";
                  return (
                    <Fragment key={r.id}>
                      <TableRow className="cursor-pointer" onClick={() => setExpanded(isOpen ? null : r.id)}>
                        <TableCell className="font-medium">
                          <span className="inline-flex items-center gap-1.5">
                            {isOpen ? (
                              <ChevronUp className="size-3.5 text-muted-foreground" />
                            ) : (
                              <ChevronDown className="size-3.5 text-muted-foreground" />
                            )}
                            {r.customerName}
                            <span
                              className={`rounded px-1.5 py-0.5 text-xs font-normal ${
                                owesUs ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"
                              }`}
                            >
                              {directionLabel(r.direction)}
                            </span>
                          </span>
                        </TableCell>
                        <TableCell dir="ltr" className="text-end text-muted-foreground">
                          {r.customerPhone || "—"}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`rounded-md border px-2 py-1 font-semibold ${
                              r.remainingMinor > 0
                                ? owesUs
                                  ? "border-amber-200 bg-amber-50 text-amber-900"
                                  : "border-emerald-200 bg-emerald-50 text-emerald-800"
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
                            {owesUs ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-emerald-700"
                                disabled={r.remainingMinor <= 0}
                                onClick={() => openDialog(r, "decrease")}
                              >
                                <Minus className="size-3.5" /> استلام تسديد
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-emerald-700"
                                disabled={r.remainingMinor <= 0}
                                onClick={() => openDialog(r, "decrease")}
                              >
                                <Minus className="size-3.5" /> تسليم الباقي
                              </Button>
                            )}
                            <Button size="sm" variant="outline" onClick={() => openDialog(r, "increase")}>
                              <Plus className="size-3.5" /> {owesUs ? "إضافة دَين" : "زيادة الباقي"}
                            </Button>
                            <Button size="sm" variant="ghost" onClick={() => openDialog(r, "set")}>
                              <CircleDollarSign className="size-3.5" /> ضبط
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                      {isOpen && (
                        <TableRow>
                          <TableCell colSpan={5} className="bg-muted/30">
                            <div className="mb-2 flex justify-end gap-2">
                              <Button size="sm" variant="outline" onClick={() => setFlip(r)}>
                                تغيير نوع الحساب
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => openRename(r)}>
                                تغيير الاسم
                              </Button>
                              <PrintButton
                                build={() => customerSheet(r, fmt, settings.dateDisplay)}
                                label="كشف حساب للطباعة"
                              />
                            </div>
                            {r.entries.length === 0 ? (
                              <div className="py-2 text-sm text-muted-foreground">لا توجد حركات بعد.</div>
                            ) : (
                              <div className="max-h-64 space-y-1 overflow-y-auto py-1">
                                {r.entries.filter((e) => e.kind !== "correction").map((e) => (
                                  <div
                                    key={e.id}
                                    className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-background px-3 py-1.5 text-sm"
                                  >
                                    <TimeText iso={e.createdAt} />
                                    <span className="font-semibold">
                                      <MovementBadge kind={e.kind} direction={r.direction} drawer={e.drawerEffectMinor} />
                                    </span>
                                    <span className="tabular">
                                      <Money minor={effectiveAmount(r, e)} />
                                    </span>
                                    <span className="text-muted-foreground">
                                      الرصيد بعدها: <Money minor={e.remainingAfterMinor} />
                                    </span>
                                    {e.sessionId > 0 && (
                                      <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                        <ReceiptText className="size-3" /> جلسة #{e.sessionId}
                                      </span>
                                    )}
                                    {e.reason && <span className="text-muted-foreground">— {e.reason}</span>}
                                    {e.corrected && <CorrectedBadge />}
                                    {canFix(e) && (
                                      <Button
                                        size="sm"
                                        variant="ghost"
                                        className="h-6 px-2 text-xs"
                                        onClick={() => {
                                          setFix({ customer: r, entry: e });
                                          setFixAmount(toInput(effectiveAmount(r, e), settings.minorDigits));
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
            <DialogTitle>{editId ? info.title : "حساب جديد"}</DialogTitle>
            <DialogDescription>تُحفظ كل حركة ولا يمكن حذفها، ويُصحَّح الخطأ بحركة تصحيح.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {!editId && (
              <div className="space-y-1.5">
                <Label>نوع الحساب</Label>
                <p className="text-xs text-muted-foreground">
                  {dir === "customer_owes"
                    ? "دَين على الزبون: أخذ شيئاً ولم يدفع بعد. يزيد ما عليه لنا، ولا يتحرك الدرج."
                    : "باقي للزبون: دفع زيادة أو له رصيد عندنا. نحن ندفع له، والتسليم النقدي يخرج من الدرج."}
                </p>
                <div className="flex gap-1 rounded-lg border bg-muted/40 p-1">
                  {(["customer_owes", "owed_to_customer"] as BalanceDirection[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={dir === d}
                      onClick={() => {
                        trace("balances", "choose-direction", { direction: d });
                        setDir(d);
                      }}
                      className={`flex-1 rounded-md px-2 py-1.5 text-sm ${
                        dir === d ? "bg-background font-semibold shadow-sm" : "text-muted-foreground"
                      }`}
                    >
                      {directionLabel(d)}
                    </button>
                  ))}
                </div>
              </div>
            )}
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
                      kind === k ? "bg-background font-semibold shadow-sm" : "text-muted-foreground"
                    }`}
                  >
                    {actionText(dir, k).verb}
                  </button>
                ))}
              </div>
            )}
            {kind === "decrease" && (
              <div className="space-y-1.5">
                <Label>طريقة الحركة</Label>
                <div className="flex gap-1 rounded-lg border bg-muted/40 p-1">
                  {(
                    [
                      ["drawer", "نقداً من الدرج"],
                      ["outside", "خارج الدرج"],
                    ] as const
                  ).map(([m, text]) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={method === m}
                      onClick={() => setMethod(m)}
                      className={`flex-1 rounded-md px-2 py-1 text-sm ${
                        method === m ? "bg-background font-semibold shadow-sm" : "text-muted-foreground"
                      }`}
                    >
                      {text}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <Label>السبب (اختياري)</Label>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثال: بضاعة من المطبخ" />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button
              variant="success"
              disabled={busy || !name.trim() || !amount.trim()}
              onClick={() => (!editId && kind === "increase" ? setAsk(true) : setConfirm(true))}
            >
              متابعة
            </Button>
            <Button variant="outline" onClick={() => setOpen(false)}>
              إلغاء
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={renameOf !== null} onOpenChange={(o) => !o && !renaming && setRenameOf(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>تغيير اسم الحساب</DialogTitle>
            <DialogDescription>يحتفظ الحساب برصيده وحركاته وتاريخه، ويتغير الاسم فقط.</DialogDescription>
          </DialogHeader>
          <Input value={renameTo} maxLength={80} onChange={(e) => setRenameTo(e.target.value)} autoFocus />
          <DialogFooter className="gap-2 sm:justify-start">
            <Button onClick={saveRename} disabled={renaming || !renameTo.trim()}>
              حفظ الاسم
            </Button>
            <Button variant="outline" onClick={() => setRenameOf(null)} disabled={renaming}>
              إلغاء
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!fix} onOpenChange={(v) => !v && setFix(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>تصحيح حركة</DialogTitle>
            <DialogDescription>
              يُحفظ المبلغ السابق في السجل، ويُسجَّل الفرق كحركة تصحيح، فيتغيّر الرصيد والجلسة معاً.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="text-sm">
              <span className="text-muted-foreground">الزبون: </span>
              {fix?.customer.customerName}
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
              <Input value={fixReason} onChange={(e) => setFixReason(e.target.value)} />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button disabled={busy || !fixAmount.trim() || !fixReason.trim()} onClick={() => setFixConfirm(true)}>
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
        title="تأكيد تصحيح الحركة"
        description={`هل تريد تغيير المبلغ إلى ${fixAmount || "0"} للزبون «${fix?.customer.customerName ?? ""}»؟`}
        confirmLabel="تأكيد التصحيح"
        busy={busy}
        onConfirm={submitFix}
      />

      <Dialog open={ask} onOpenChange={setAsk}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>هل تريد تسجيل هذا الحساب في جلسة الصندوق؟</DialogTitle>
            <DialogDescription>
              الحركة في الجلسة تظهر في حركات الصندوق اليوم. وإن كان الحساب رصيداً سابقاً فسجّله كضبط بلا أثر على الجلسة.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col gap-2 sm:flex-col sm:justify-start">
            <Button
              onClick={() => {
                setUseSess(true);
                setAsk(false);
                setConfirm(true);
              }}
            >
              نعم، سجّله في الجلسة المفتوحة
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setUseSess(false);
                setAsk(false);
                setConfirm(true);
              }}
            >
              لا، في الذمم فقط
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setKind("set");
                setUseSess(false);
                setAsk(false);
                setConfirm(true);
              }}
            >
              رصيد سابق: ضبط بلا أثر على الجلسة
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!flip}
        onOpenChange={(v) => !v && setFlip(null)}
        title="تغيير نوع الحساب"
        description={
          flip
            ? `الحساب «${flip.customerName}» الآن: ${directionLabel(flip.direction)}. سيصبح: ${directionLabel(
                flip.direction === "customer_owes" ? "owed_to_customer" : "customer_owes",
              )}. الأرصدة لا تتغير، لكن أثر الحركات النقدية على الدرج يُقلب. هل تريد المتابعة؟`
            : ""
        }
        confirmLabel="تغيير النوع"
        busy={flipBusy}
        onConfirm={async () => {
          if (!flip) return;
          setFlipBusy(true);
          try {
            await api.customerBalances.setDirection({
              id: flip.id,
              direction: flip.direction === "customer_owes" ? "owed_to_customer" : "customer_owes",
            });
            toast.success("تم تغيير نوع الحساب");
            setFlip(null);
            await load();
          } catch (e) {
            toast.error(errMsg(e));
          } finally {
            setFlipBusy(false);
          }
        }}
      />

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="تأكيد الحركة"
        description={`هل تريد ${info.verb} مبلغ ${amount || "0"} للزبون «${name || "المحدد"}»؟`}
        confirmLabel="تأكيد وحفظ"
        busy={busy}
        onConfirm={submit}
      />
    </div>
  );
}
