import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { api, errMsg, type Payout } from "@/cash/api";
import { toInput } from "@/cash/money";
import { useCashSettings } from "@/cash/settings";
import { Money } from "@/cash/ui";

export function CorrectPayoutDialog({
  open,
  onOpenChange,
  payout,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  payout: Payout | null;
  onDone: () => void;
}) {
  const { settings } = useCashSettings();
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open || !payout) return;
    setAmount(toInput(payout.paidMinor, settings.minorDigits));
    setReason("");
    setConfirm(false);
  }, [open, payout, settings.minorDigits]);

  if (!payout) return null;

  const submit = async () => {
    setBusy(true);
    try {
      await api.customerBalances.correctPayout({
        entryId: payout.entryId,
        amount,
        reason,
      });
      toast.success("تم تصحيح التسديد وحُفظ المبلغ السابق");
      setConfirm(false);
      onOpenChange(false);
      onDone();
    } catch (e) {
      setConfirm(false);
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>تصحيح تسليم باقي</DialogTitle>
            <DialogDescription>
              يتغيّر رصيد الزبون وحساب الجلسة معاً، ويبقى التسديد ظاهراً بعلامة
              «مصحَّح». لإلغائه اجعل المبلغ 0.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setConfirm(true);
            }}
          >
            <div className="rounded-md border bg-muted/40 p-3 text-sm">
              <div className="flex items-center justify-between py-0.5">
                <span className="text-muted-foreground">الزبون</span>
                <span className="font-medium">{payout.customerName}</span>
              </div>
              <div className="flex items-center justify-between py-0.5">
                <span className="text-muted-foreground">المسلَّم حالياً</span>
                <Money minor={payout.paidMinor} className="font-medium" />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="cp-amount">
                المبلغ الصحيح ({settings.currencyLabel})
              </Label>
              <Input
                id="cp-amount"
                autoFocus
                dir="ltr"
                inputMode="decimal"
                className="tabular text-start"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cp-reason">سبب التصحيح (مطلوب)</Label>
              <Input
                id="cp-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
            <DialogFooter className="gap-2 sm:justify-start">
              <Button type="submit" disabled={busy}>
                متابعة
              </Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => onOpenChange(false)}
              >
                إلغاء
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="تأكيد تصحيح التسديد"
        description={`هل تريد تصحيح تسليم «${payout.customerName}» من ${toInput(payout.paidMinor, settings.minorDigits)} إلى ${amount || "0"}؟ سيتغيّر رصيد الزبون وفرق جلسته، ويبقى المبلغ السابق ظاهراً.`}
        confirmLabel="تأكيد وحفظ التصحيح"
        busy={busy}
        onConfirm={submit}
      />
    </>
  );
}
