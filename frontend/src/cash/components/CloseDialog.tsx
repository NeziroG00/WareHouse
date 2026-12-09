import { useEffect, useState, type ReactNode } from "react";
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
import { api, errMsg, type Preview } from "@/cash/api";
import { DiffBadge, Money } from "@/cash/ui";
import { useCashSettings } from "@/cash/settings";
import { ConfirmDialog } from "@/components/ConfirmDialog";

/** ملخص الحساب الحي: المصروفات، المتوقع، الفعلي، الفرق. */
export function PreviewPanel({
  preview,
  counted,
}: {
  preview: Preview | null;
  counted: boolean;
}) {
  if (!preview) return null;
  const row = (label: string, value: ReactNode) => (
    <div className="flex items-center justify-between py-1">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
  return (
    <div className="rounded-md border bg-muted/40 p-3 text-sm">
      {row(
        "مصروفات الصندوق في الجلسة",
        <Money minor={preview.expensesMinor} />,
      )}
      {preview.payoutsMinor > 0 &&
        row("تسليم باقي زبائن (نقداً)", <Money minor={preview.payoutsMinor} />)}
      {preview.valid ? (
        <>
          {row(
            `المتوقع في الدرج (= ${preview.sheetIncludesExpenses ? "الكشف" : "الكشف − المصروفات"}${
              preview.payoutsMinor > 0 ? " − تسليمات الباقي" : ""
            })`,
            <Money minor={preview.expectedMinor} />,
          )}
          {counted &&
            row(
              "الفرق",
              <DiffBadge status={preview.status} minor={preview.diffMinor} />,
            )}
        </>
      ) : (
        preview.message && (
          <div className="pt-1 text-xs text-red-600">{preview.message}</div>
        )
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
      const s = await api.sessions.close({
        label,
        paper,
        counted,
        shortageReason: reason,
        note,
      });
      const st = s.closing?.status;
      toast.success(
        st === "shortage"
          ? "أُغلقت الجلسة مع تسجيل العجز"
          : "أُغلقت الجلسة وبدأ سجل صرف جديد",
      );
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
            أدخل مبلغ الكشف الورقي والمبلغ الفعلي في الدرج. تُحفظ الجلسة
            بمصروفاتها ويبدأ سجل صرف جديد فارغ.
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
              <Label htmlFor="cl-paper">
                المبلغ في الكشف الورقي ({settings.currencyLabel})
              </Label>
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
              <Label htmlFor="cl-counted">
                المبلغ الفعلي في الدرج ({settings.currencyLabel})
              </Label>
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
              <Label htmlFor="cl-reason">
                {status === "shortage"
                  ? "سبب العجز (مطلوب)"
                  : "سبب الزيادة (اختياري)"}
              </Label>
              <Input
                id="cl-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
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
              <Input
                id="cl-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:justify-start">
            <Button type="submit" disabled={busy || !preview?.valid}>
              إغلاق الجلسة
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
