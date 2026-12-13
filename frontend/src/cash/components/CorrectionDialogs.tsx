import { useEffect, useState, type ReactNode } from "react";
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
import { ConfirmDialog, DateText } from "@/components/common";
import { api, errMsg, type Closing, type Correction, type DiffStatus, type Payout, type Preview } from "@/cash/api";
import { Money, toInput, useCashSettings } from "@/cash/ui";
import { PreviewPanel } from "@/cash/components/SessionDialogs";

/* ---------- عرض سجل التصحيحات ---------- */

function diffInline(minor: number): ReactNode {
  const status: DiffStatus = minor < 0 ? "shortage" : minor > 0 ? "surplus" : "balanced";
  if (status === "balanced") return "مطابق";
  return (
    <span className={status === "shortage" ? "text-red-600" : "text-amber-700"}>
      {status === "shortage" ? "عجز" : "زيادة"} <Money minor={Math.abs(minor)} />
    </span>
  );
}

const text = (s: string) => (s ? s : "—");

interface Change {
  label: string;
  before: ReactNode;
  after: ReactNode;
}

function changes(c: Correction): Change[] {
  const { before: b, after: a } = c;
  const out: Change[] = [];
  if (c.entity === "expense") {
    if (b.amountMinor !== a.amountMinor)
      out.push({
        label: "المبلغ",
        before: <Money minor={b.amountMinor} />,
        after: a.amountMinor === 0 ? "ملغاة (صفر)" : <Money minor={a.amountMinor} />,
      });
    if (b.purpose !== a.purpose) out.push({ label: "الغرض", before: text(b.purpose), after: text(a.purpose) });
    if (b.note !== a.note) out.push({ label: "الملاحظة", before: text(b.note), after: text(a.note) });
  } else {
    if (b.paperMinor !== a.paperMinor)
      out.push({ label: "مبلغ الكشف", before: <Money minor={b.paperMinor} />, after: <Money minor={a.paperMinor} /> });
    if (b.countedMinor !== a.countedMinor)
      out.push({ label: "المبلغ الفعلي", before: <Money minor={b.countedMinor} />, after: <Money minor={a.countedMinor} /> });
    if (b.diffMinor !== a.diffMinor) out.push({ label: "الفرق", before: diffInline(b.diffMinor), after: diffInline(a.diffMinor) });
    if (b.shortageReason !== a.shortageReason)
      out.push({ label: "سبب الفرق", before: text(b.shortageReason), after: text(a.shortageReason) });
    if (b.note !== a.note) out.push({ label: "الملاحظة", before: text(b.note), after: text(a.note) });
    if (b.customerName !== a.customerName)
      out.push({ label: "اسم الزبون", before: text(b.customerName), after: text(a.customerName) });
    if (b.customerPhone !== a.customerPhone)
      out.push({ label: "رقم الهاتف", before: text(b.customerPhone), after: text(a.customerPhone) });
    if (b.remainingMinor !== a.remainingMinor)
      out.push({
        label: "المبلغ الباقي",
        before: b.remainingMinor > 0 ? <Money minor={b.remainingMinor} /> : "—",
        after: a.remainingMinor > 0 ? <Money minor={a.remainingMinor} /> : "—",
      });
  }
  return out;
}

/** يعرض ما تغيّر في تصحيح واحد: «المبلغ: ~~30.000~~ ← 20.000». */
export function CorrectionChanges({ c }: { c: Correction }) {
  const list = changes(c);
  return (
    <ul className="space-y-1 text-sm">
      {list.map((x) => (
        <li key={x.label} className="flex flex-wrap items-center gap-2">
          <span className="text-muted-foreground">{x.label}:</span>
          <span className="text-muted-foreground line-through">{x.before}</span>
          <span aria-hidden>←</span>
          <span className="font-medium">{x.after}</span>
        </li>
      ))}
    </ul>
  );
}

/** نافذة سجل تصحيحات سجل واحد (مصروف أو إغلاق) بالترتيب الزمني. */
export function HistoryDialog({
  open,
  onOpenChange,
  title,
  history,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  history: Correction[];
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>كل التصحيحات محفوظة ولا يمكن حذفها، والقيمة الأصلية تبقى ظاهرة.</DialogDescription>
        </DialogHeader>
        <ol className="max-h-[60vh] space-y-3 overflow-auto">
          {history.map((c, i) => (
            <li key={c.id} className="rounded-md border p-3">
              <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
                <span>التصحيح {i + 1}</span>
                <DateText iso={c.createdAt} />
              </div>
              <CorrectionChanges c={c} />
              <div className="mt-2 text-sm">
                <span className="text-muted-foreground">السبب: </span>
                {c.reason}
              </div>
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- تصحيح الإغلاق ---------- */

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
            <Button type="button" onClick={() => setConfirmOpen(true)} disabled={busy || !preview?.valid}>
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
        onConfirm={() => {
          void submit();
        }}
      />
    </Dialog>
  );
}

/* ---------- تصحيح تسليم باقي ---------- */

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
      // الزيادة (دَين أو باقي جديد) تُصحَّح كدَين، والتسليم أو الاستلام النقدي كتسديد
      if (payout.kind === "increase") {
        await api.customerBalances.correctDebt({ entryId: payout.entryId, amount, reason });
      } else {
        await api.customerBalances.correctPayout({ entryId: payout.entryId, amount, reason });
      }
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
              يتغيّر رصيد الزبون وحساب الجلسة معاً، ويبقى التسديد ظاهراً بعلامة «مصحَّح». لإلغائه اجعل المبلغ 0.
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
              <Label htmlFor="cp-amount">المبلغ الصحيح ({settings.currencyLabel})</Label>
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
              <Input id="cp-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <DialogFooter className="gap-2 sm:justify-start">
              <Button type="submit" disabled={busy}>
                متابعة
              </Button>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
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
