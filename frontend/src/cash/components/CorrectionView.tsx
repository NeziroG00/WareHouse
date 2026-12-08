import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Correction, DiffStatus } from "@/cash/api";
import { DateText } from "@/components/common";
import { Money } from "@/cash/ui";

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
      out.push({ label: "المبلغ الباقي", before: b.remainingMinor > 0 ? <Money minor={b.remainingMinor} /> : "—", after: a.remainingMinor > 0 ? <Money minor={a.remainingMinor} /> : "—" });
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
