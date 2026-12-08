import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, errMsg, type Expense } from "@/cash/api";
import { toInput } from "@/cash/money";
import { useCashSettings } from "@/cash/settings";
import { ConfirmDialog } from "@/components/ConfirmDialog";

/** تسجيل مصروف جديد، أو تصحيح مصروف موجود (عند تمرير expense). */
export function ExpenseDialog({
  open,
  onOpenChange,
  expense,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  expense?: Expense | null;
  onDone: () => void;
}) {
  const { settings } = useCashSettings();
  const [amount, setAmount] = useState("");
  const [purpose, setPurpose] = useState("");
  const [note, setNote] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmAgain, setConfirmAgain] = useState(false);
  const [purposes, setPurposes] = useState<string[]>([]);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [remaining, setRemaining] = useState("");
  const amountRef = useRef<HTMLInputElement>(null);
  const correcting = !!expense;

  useEffect(() => {
    if (!open) return;
    setAmount(expense ? toInput(expense.amountMinor, settings.minorDigits) : "");
    setPurpose(expense?.purpose ?? "");
    setNote(expense?.note ?? "");
    setReason("");
    setCustomerName(expense?.customerName ?? "");
    setCustomerPhone(expense?.customerPhone ?? "");
    setRemaining(expense ? toInput(expense.remainingMinor, settings.minorDigits) : "");
    api.expenses
      .purposes()
      .then(setPurposes)
      .catch(() => undefined);
  }, [open, expense, settings.minorDigits]);

  const submit = async (again: boolean) => {
    setBusy(true);
    try {
      if (expense) {
        await api.expenses.correct({ id: expense.id, amount, purpose, note, customerName, customerPhone, remaining, reason });
        toast.success("تم تصحيح المصروف وحُفظ المبلغ السابق");
        onOpenChange(false);
      } else {
        await api.expenses.add({ amount, purpose, note, customerName, customerPhone, remaining });
        toast.success("تم تسجيل المصروف");
        if (again) {
          setAmount("");
          setPurpose("");
          setNote("");
          setCustomerName("");
          setCustomerPhone("");
          setRemaining("");
          amountRef.current?.focus();
        } else {
          onOpenChange(false);
        }
      }
      setConfirmOpen(false);
      onDone();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{correcting ? "تصحيح مصروف" : "تسجيل مصروف من الصندوق"}</DialogTitle>
          <DialogDescription>
            {correcting
              ? "لا يُحذف المصروف: يبقى ظاهراً مع علامة «مصحَّح» والمبلغ السابق. لإلغائه اجعل المبلغ 0."
              : "المبلغ الذي خرج من الدرج (مثل شراء مستلزمات بسيطة للمطعم)."}
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setConfirmAgain(false);
            setConfirmOpen(true);
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="exp-amount">المبلغ ({settings.currencyLabel})</Label>
            <Input
              id="exp-amount"
              ref={amountRef}
              autoFocus
              dir="ltr"
              inputMode="decimal"
              className="tabular text-start"
              value={amount}
              placeholder="0"
              onChange={(e) => setAmount(e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="exp-purpose">الغرض</Label>
            <Input
              id="exp-purpose"
              list="boxmut-purposes"
              value={purpose}
              placeholder="مثال: ماء شرب"
              onChange={(e) => setPurpose(e.target.value)}
            />
            <datalist id="boxmut-purposes">
              {purposes.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
            {!correcting && purposes.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {purposes.slice(0, 6).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPurpose(p)}
                    className="rounded-full border px-2.5 py-0.5 text-xs hover:bg-accent"
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="exp-note">ملاحظات (اختياري)</Label>
            <Input id="exp-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          {correcting && (
            <div className="space-y-2">
              <Label htmlFor="exp-reason">سبب التصحيح (مطلوب)</Label>
              <Input id="exp-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="exp-customer">اسم الزبون (اختياري)</Label>
              <Input id="exp-customer" value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="اسم الزبون" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="exp-phone">رقم الهاتف (اختياري)</Label>
              <Input id="exp-phone" dir="ltr" inputMode="tel" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="09..." />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="exp-remaining">المبلغ الباقي (اختياري)</Label>
            <Input id="exp-remaining" dir="ltr" inputMode="decimal" className="tabular text-start" value={remaining} onChange={(e) => setRemaining(e.target.value)} placeholder="0" />
          </div>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button type="submit" disabled={busy}>
              {correcting ? "حفظ التصحيح" : "حفظ"}
            </Button>
            {!correcting && (
              <Button type="button" variant="outline" disabled={busy} onClick={() => { setConfirmAgain(true); setConfirmOpen(true); }}>
                حفظ وإضافة آخر
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              إلغاء
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={correcting ? "تأكيد تصحيح المصروف" : "تأكيد تسجيل المصروف"}
        description={correcting
          ? `هل تريد تصحيح المصروف إلى ${amount || "0"} ${settings.currencyLabel}؟ سيُحفظ المبلغ السابق.`
          : `هل تريد تسجيل مصروف بقيمة ${amount || "0"} ${settings.currencyLabel}؟`}
        confirmLabel="تأكيد وإكمال العملية"
        busy={busy}
        onConfirm={() => submit(confirmAgain)}
      />
    </Dialog>
  );
}
