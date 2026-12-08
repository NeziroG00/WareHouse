import { useState, type ReactNode } from "react";
import { AlertTriangle, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import type { Correction, Expense, Session } from "@/cash/api";
import { Th } from "@/components/common";
import { CorrectedBadge, DiffBadge, Money, TimeText } from "@/cash/ui";
import { HistoryDialog } from "@/cash/components/CorrectionView";
import { ExpenseDialog } from "@/cash/components/ExpenseDialog";
import { CorrectClosingDialog } from "@/cash/components/CorrectClosingDialog";

export const sessionTitle = (s: Pick<Session, "id" | "label">) => s.label || `جلسة ${s.id}`;

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-semibold">{children}</div>
    </div>
  );
}

/** بطاقة جلسة: مصروفاتها، وملخص إغلاقها، مع التصحيح وسجل التصحيحات. */
export function SessionCard({ session: s, onChanged }: { session: Session; onChanged: () => void }) {
  const [editing, setEditing] = useState<Expense | null>(null);
  const [history, setHistory] = useState<{ title: string; list: Correction[] } | null>(null);
  const [fixClosing, setFixClosing] = useState(false);
  const c = s.closing;

  return (
    <Card className="gap-0 overflow-hidden p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-3">
        <div>
          <div className="flex items-center gap-2 font-semibold">
            {sessionTitle(s)}
            {s.status === "open" ? (
              <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800">
                مفتوحة
              </Badge>
            ) : (
              <Badge variant="secondary">مغلقة</Badge>
            )}
          </div>
          <div className="text-xs text-muted-foreground">
            من <TimeText iso={s.openedAt} />
            {s.closedAt && (
              <>
                {" "}
                إلى <TimeText iso={s.closedAt} />
              </>
            )}
          </div>
        </div>
        <div className="text-sm">
          مجموع المصروفات: <Money minor={s.expensesMinor} className="font-bold" />
        </div>
      </div>

      {s.expenses.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">لا توجد مصروفات في هذه الجلسة</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <Th className="w-20">الوقت</Th>
              <Th>الغرض</Th>
              <Th className="w-44">المبلغ</Th>
              <Th>الزبون</Th>
              <Th className="w-36">الباقي</Th>
              <Th>ملاحظات</Th>
              <Th className="w-28">الحالة</Th>
              <Th className="w-24" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {s.expenses.map((e) => (
              <TableRow key={e.id} className={e.voided ? "text-muted-foreground" : undefined}>
                <TableCell>
                  <TimeText iso={e.createdAt} />
                </TableCell>
                <TableCell className={e.voided ? "line-through" : undefined}>{e.purpose}</TableCell>
                <TableCell>
                  {e.voided ? (
                    <Money minor={e.originalAmountMinor} className="line-through" />
                  ) : (
                    <Money minor={e.amountMinor} className="font-medium" />
                  )}
                  {e.corrected && !e.voided && (
                    <div className="text-xs text-muted-foreground">
                      كان: <Money minor={e.originalAmountMinor} className="line-through" />
                    </div>
                  )}
                </TableCell>
                <TableCell>
                  {e.customerName ? (
                    <div>
                      <div className="font-medium">{e.customerName}</div>
                      {e.customerPhone && <div dir="ltr" className="text-xs text-muted-foreground text-end">{e.customerPhone}</div>}
                    </div>
                  ) : "—"}
                </TableCell>
                <TableCell>{e.remainingMinor > 0 ? <Money minor={e.remainingMinor} /> : "—"}</TableCell>
                <TableCell className="text-muted-foreground">{e.note || "—"}</TableCell>
                <TableCell>
                  {e.corrected && (
                    <CorrectedBadge
                      label={e.voided ? "ملغاة" : "مصحَّح"}
                      onClick={() => setHistory({ title: `تصحيحات: ${e.purpose}`, list: e.history })}
                    />
                  )}
                </TableCell>
                <TableCell>
                  <Button variant="ghost" size="sm" onClick={() => setEditing(e)}>
                    <Pencil className="size-3.5" />
                    تصحيح
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {c && (
        <div className="space-y-3 border-t bg-muted/20 px-4 py-3">
          <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
            <Line label="المبلغ في الكشف">
              <Money minor={c.paperMinor} />
            </Line>
            <Line label="مصروفات الصندوق">
              <Money minor={c.expensesMinor} />
            </Line>
            <Line label="المتوقع في الدرج">
              <Money minor={c.expectedMinor} />
            </Line>
            <Line label="الفعلي في الدرج">
              <Money minor={c.countedMinor} />
            </Line>
            <Line label="الفرق">
              <DiffBadge status={c.status} minor={c.diffMinor} />
            </Line>
            <div className="ms-auto flex items-center gap-2">
              {c.corrected && (
                <CorrectedBadge onClick={() => setHistory({ title: "تصحيحات الإغلاق", list: c.history })} />
              )}
              <Button variant="outline" size="sm" onClick={() => setFixClosing(true)}>
                <Pencil className="size-3.5" />
                تصحيح الإغلاق
              </Button>
            </div>
          </div>
          {c.shortageReason && (
            <div className="text-sm">
              <span className="text-muted-foreground">سبب الفرق: </span>
              {c.shortageReason}
            </div>
          )}
          {c.note && (
            <div className="text-sm">
              <span className="text-muted-foreground">ملاحظات: </span>
              {c.note}
            </div>
          )}
          {c.stale && (
            <div className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                صُحّحت مصروفات هذه الجلسة بعد إغلاقها، فتغيّر الفرق من{" "}
                <DiffBadge
                  status={c.recordedDiffMinor < 0 ? "shortage" : c.recordedDiffMinor > 0 ? "surplus" : "balanced"}
                  minor={c.recordedDiffMinor}
                />{" "}
                (عند التدوين) إلى الفرق الحالي أعلاه. يمكنك تصحيح الإغلاق ليتطابق مع الوضع الجديد.
              </span>
            </div>
          )}
        </div>
      )}

      <ExpenseDialog
        open={!!editing}
        onOpenChange={(v) => !v && setEditing(null)}
        expense={editing}
        onDone={onChanged}
      />
      <CorrectClosingDialog open={fixClosing} onOpenChange={setFixClosing} closing={c} onDone={onChanged} />
      <HistoryDialog
        open={!!history}
        onOpenChange={(v) => !v && setHistory(null)}
        title={history?.title ?? ""}
        history={history?.list ?? []}
      />
    </Card>
  );
}
