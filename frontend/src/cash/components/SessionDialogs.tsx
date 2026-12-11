import { useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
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
} from "@/components/ui";
import { ConfirmDialog } from "@/components/common";
import { api, errMsg, type Expense, type Preview } from "@/cash/api";
import { DiffBadge, Money, toInput, useCashSettings } from "@/cash/ui";

/** ملخص الحساب الحي: المصروفات، المتوقع، الفعلي، الفرق. */
export function PreviewPanel({ preview, counted }: { preview: Preview | null; counted: boolean }) {
  if (!preview) return null;
  const row = (label: string, value: ReactNode) => (
    <div className="flex items-center justify-between py-1">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
  return (
    <div className="rounded-md border bg-muted/40 p-3 text-sm">
      {row("مصروفات الصندوق في الجلسة", <Money minor={preview.expensesMinor} />)}
      {preview.payoutsMinor > 0 && row("تسليم باقي زبائن (نقداً)", <Money minor={preview.payoutsMinor} />)}
      {preview.valid ? (
        <>
          {row(
            `المتوقع في الدرج (= ${preview.sheetIncludesExpenses ? "الكشف" : "الكشف − المصروفات"}${
              preview.payoutsMinor > 0 ? " − تسليمات الباقي" : ""
            })`,
            <Money minor={preview.expectedMinor} />,
          )}
          {counted && row("الفرق", <DiffBadge status={preview.status} minor={preview.diffMinor} />)}
        </>
      ) : (
        preview.message && <div className="pt-1 text-xs text-red-600">{preview.message}</div>
      )}
    </div>
  );
}

export function CloseDialog({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onDone: () => void;
}) {
  const { settings } = useCashSettings();
  const [label, setLabel] = useState("");
  const [paper, setPaper] = useState("");
  const [counted, setCounted] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    if (open) {
      setLabel("");
      setPaper("");
      setCounted("");
      setReason("");
      setNote("");
      setPreview(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    const t = setTimeout(() => {
      api.sessions
        .preview({ paper, counted })
        .then((p) => live && setPreview(p))
        .catch(() => undefined);
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [open, paper, counted]);

  const status = preview?.valid ? preview.status : "balanced";
  const submit = async () => {
    setBusy(true);
    try {
      const s = await api.sessions.close({ label, paper, counted, shortageReason: reason, note });
      const st = s.closing?.status;
      toast.success(st === "shortage" ? "أُغلقت الجلسة مع تسجيل العجز" : "أُغلقت الجلسة وبدأ سجل صرف جديد");
      onOpenChange(false);
      onDone();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>إغلاق الجلسة</DialogTitle>
          <DialogDescription>
            أدخل مبلغ الكشف الورقي والمبلغ الفعلي في الدرج. تُحفظ الجلسة بمصروفاتها ويبدأ سجل صرف جديد فارغ.
          </DialogDescription>
        </DialogHeader>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setConfirmOpen(true);
          }}
        >
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="cl-paper">المبلغ في الكشف الورقي ({settings.currencyLabel})</Label>
              <Input
                id="cl-paper"
                autoFocus
                dir="ltr"
                inputMode="decimal"
                className="tabular text-start"
                value={paper}
                onChange={(e) => setPaper(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cl-counted">المبلغ الفعلي في الدرج ({settings.currencyLabel})</Label>
              <Input
                id="cl-counted"
                dir="ltr"
                inputMode="decimal"
                className="tabular text-start"
                value={counted}
                onChange={(e) => setCounted(e.target.value)}
              />
            </div>
          </div>

          <PreviewPanel preview={preview} counted={counted.trim() !== ""} />

          {preview?.valid && status !== "balanced" && (
            <div className="space-y-2">
              <Label htmlFor="cl-reason">{status === "shortage" ? "سبب العجز (مطلوب)" : "سبب الزيادة (اختياري)"}</Label>
              <Input id="cl-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="cl-label">اسم الجلسة (اختياري)</Label>
              <Input
                id="cl-label"
                value={label}
                placeholder="مثال: الفترة المسائية"
                onChange={(e) => setLabel(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cl-note">ملاحظات (اختياري)</Label>
              <Input id="cl-note" value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:justify-start">
            <Button type="submit" disabled={busy || !preview?.valid}>
              إغلاق الجلسة
            </Button>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              إلغاء
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        onConfirm={() => {
          setConfirmOpen(false);
          void submit();
        }}
        title="تأكيد إغلاق الجلسة"
        description="هل أنت متأكد أنك تريد إغلاق هذه الجلسة؟ لا يمكن التراجع عن هذا الإجراء."
      />
    </Dialog>
  );
}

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
  const amountRef = useRef<HTMLInputElement>(null);
  const correcting = !!expense;

  useEffect(() => {
    if (!open) return;
    setAmount(expense ? toInput(expense.amountMinor, settings.minorDigits) : "");
    setPurpose(expense?.purpose ?? "");
    setNote(expense?.note ?? "");
    setReason("");
    api.expenses
      .purposes()
      .then(setPurposes)
      .catch(() => undefined);
  }, [open, expense, settings.minorDigits]);

  const submit = async (again: boolean) => {
    setBusy(true);
    try {
      if (expense) {
        await api.expenses.correct({ id: expense.id, amount, purpose, note, reason });
        toast.success("تم تصحيح المصروف وحُفظ المبلغ السابق");
        onOpenChange(false);
      } else {
        await api.expenses.add({ amount, purpose, note });
        toast.success("تم تسجيل المصروف");
        if (again) {
          setAmount("");
          setPurpose("");
          setNote("");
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
          <DialogFooter className="gap-2 sm:justify-start">
            <Button type="submit" disabled={busy}>
              {correcting ? "حفظ التصحيح" : "حفظ"}
            </Button>
            {!correcting && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setConfirmAgain(true);
                  setConfirmOpen(true);
                }}
              >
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
        description={
          correcting
            ? `هل تريد تصحيح المصروف إلى ${amount || "0"} ${settings.currencyLabel}؟ سيُحفظ المبلغ السابق.`
            : `هل تريد تسجيل مصروف بقيمة ${amount || "0"} ${settings.currencyLabel}؟`
        }
        confirmLabel="تأكيد وإكمال العملية"
        busy={busy}
        onConfirm={() => submit(confirmAgain)}
      />
    </Dialog>
  );
}
