import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, errMsg, type Closing, type Preview } from "@/cash/api";
import { toInput } from "@/cash/money";
import { useCashSettings } from "@/cash/settings";
import { PreviewPanel } from "@/cash/components/CloseDialog";
import { ConfirmDialog } from "@/components/ConfirmDialog";

/** تصحيح إغلاق جلسة: تبقى القيم السابقة وسبب التصحيح محفوظة وظاهرة. */
export function CorrectClosingDialog({
  open,
  onOpenChange,
  closing,
  onDone,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  closing: Closing | null;
  onDone: () => void;
}) {
  const { settings } = useCashSettings();
  const [paper, setPaper] = useState("");
  const [counted, setCounted] = useState("");
  const [shortage, setShortage] = useState("");
  const [note, setNote] = useState("");
  const [why, setWhy] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    if (!open || !closing) return;
    setPaper(toInput(closing.paperMinor, settings.minorDigits));
    setCounted(toInput(closing.countedMinor, settings.minorDigits));
    setShortage(closing.shortageReason);
    setNote(closing.note);
    setWhy("");
  }, [open, closing, settings.minorDigits]);

  useEffect(() => {
    if (!open || !closing) return;
    let live = true;
    const t = setTimeout(() => {
      api.sessions
        .preview({ paper, counted, closingId: closing.id })
        .then((p) => live && setPreview(p))
        .catch(() => undefined);
    }, 200);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [open, closing, paper, counted]);

  if (!closing) return null;
  const status = preview?.valid ? preview.status : closing.status;

  const submit = async () => {
    setBusy(true);
    try {
      await api.sessions.correctClosing({
        closingId: closing.id,
        paper,
        counted,
        shortageReason: shortage,
        note,
        reason: why,
      });
      toast.success("تم تصحيح الإغلاق وحُفظت القيم السابقة");
      onOpenChange(false);
      onDone();
      setConfirmOpen(false);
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
          <DialogTitle>تصحيح الإغلاق</DialogTitle>
          <DialogDescription>يبقى الإغلاق ظاهراً بعلامة «مصحَّح» مع القيم قبل التصحيح وسببه.</DialogDescription>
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
              <Label htmlFor="cc-paper">المبلغ في الكشف ({settings.currencyLabel})</Label>
              <Input
                id="cc-paper"
                autoFocus
                dir="ltr"
                inputMode="decimal"
                className="tabular text-start"
                value={paper}
                onChange={(e) => setPaper(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="cc-counted">المبلغ الفعلي ({settings.currencyLabel})</Label>
              <Input
                id="cc-counted"
                dir="ltr"
                inputMode="decimal"
                className="tabular text-start"
                value={counted}
                onChange={(e) => setCounted(e.target.value)}
              />
            </div>
          </div>
          <PreviewPanel preview={preview} counted />
          {status !== "balanced" && (
            <div className="space-y-2">
              <Label htmlFor="cc-shortage">{status === "shortage" ? "سبب العجز (مطلوب)" : "سبب الزيادة (اختياري)"}</Label>
              <Input id="cc-shortage" value={shortage} onChange={(e) => setShortage(e.target.value)} />
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="cc-note">ملاحظات (اختياري)</Label>
            <Input id="cc-note" value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="cc-why">سبب التصحيح (مطلوب)</Label>
            <Input id="cc-why" value={why} onChange={(e) => setWhy(e.target.value)} />
          </div>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button
              type="button"
              onClick={() => setConfirmOpen(true)}
              disabled={busy || !preview?.valid}
            >
              حفظ التصحيح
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
        title="تأكيد تصحيح الإغلاق"
        description="هل تريد اعتماد تصحيح الإغلاق وحفظ القيم السابقة؟"
        confirmLabel="تأكيد وتصحيح الإغلاق"
        busy={busy}
        onConfirm={() => { void submit(); }}
      />
    </Dialog>
  );
}
