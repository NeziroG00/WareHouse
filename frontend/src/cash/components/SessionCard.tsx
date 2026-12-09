import { useState, type ReactNode } from "react";
import { AlertTriangle, CircleDollarSign, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Panel, PanelFooter, PanelHeader } from "@/components/ui/panel";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Correction, Expense, Payout, Session } from "@/cash/api";
import { Th } from "@/components/common";
import { CorrectedBadge, DiffBadge, Money, TimeText } from "@/cash/ui";
import { HistoryDialog } from "@/cash/components/CorrectionView";
import { ExpenseDialog } from "@/cash/components/ExpenseDialog";
import { CorrectClosingDialog } from "@/cash/components/CorrectClosingDialog";
import { CorrectPayoutDialog } from "@/cash/components/CorrectPayoutDialog";

export const sessionTitle = (s: Pick<Session, "id" | "label">) =>
  s.label || `جلسة ${s.id}`;

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="font-semibold">{children}</div>
    </div>
  );
}

/** بطاقة جلسة: مصروفاتها، وملخص إغلاقها، مع التصحيح وسجل التصحيحات. */
export function SessionCard({
  session: s,
  onChanged,
}: {
  session: Session;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState<Expense | null>(null);
  const [history, setHistory] = useState<{
    title: string;
    list: Correction[];
  } | null>(null);
  const [fixClosing, setFixClosing] = useState(false);
  const [fixPayout, setFixPayout] = useState<Payout | null>(null);
  const c = s.closing;

  return (
    <Panel className="gap-0 overflow-hidden p-0">
      <PanelHeader
        title={
          <>
            {sessionTitle(s)}
            {s.status === "open" ? (
              <Badge
                variant="outline"
                className="border-amber-300 bg-amber-50 text-amber-800"
              >
                مفتوحة
              </Badge>
            ) : (
              <Badge variant="secondary">مغلقة</Badge>
            )}
          </>
        }
        description={
          <>
            من <TimeText iso={s.openedAt} />
            {s.closedAt && (
              <>
                {" "}
                إلى <TimeText iso={s.closedAt} />
              </>
            )}
          </>
        }
        trailing={
          <>
            مجموع المصروفات:{" "}
            <Money minor={s.expensesMinor} className="font-bold" />
            {s.payouts.length > 0 && (
              <>
                {" "}
                · تسليم باقي:{" "}
                <Money minor={s.payoutsMinor} className="font-bold" />
              </>
            )}
          </>
        }
      />

      {s.expenses.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          لا توجد مصروفات في هذه الجلسة
        </p>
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
              <TableRow
                key={e.id}
                className={e.voided ? "text-muted-foreground" : undefined}
              >
                <TableCell>
                  <TimeText iso={e.createdAt} />
                </TableCell>
                <TableCell className={e.voided ? "line-through" : undefined}>
                  {e.purpose}
                </TableCell>
                <TableCell>
                  {e.voided ? (
                    <Money
                      minor={e.originalAmountMinor}
                      className="line-through"
                    />
                  ) : (
                    <Money minor={e.amountMinor} className="font-medium" />
                  )}
                  {e.corrected && !e.voided && (
                    <div className="text-xs text-muted-foreground">
                      كان:{" "}
                      <Money
                        minor={e.originalAmountMinor}
                        className="line-through"
                      />
                    </div>
                  )}
                </TableCell>
                <TableCell>
                  {e.customerName ? (
                    <div>
                      <div className="font-medium">{e.customerName}</div>
                      {e.customerPhone && (
                        <div
                          dir="ltr"
                          className="text-xs text-muted-foreground text-end"
                        >
                          {e.customerPhone}
                        </div>
                      )}
                    </div>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell>
                  {e.remainingMinor > 0 ? (
                    <Money minor={e.remainingMinor} />
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {e.note || "—"}
                </TableCell>
                <TableCell>
                  {e.corrected && (
                    <CorrectedBadge
                      label={e.voided ? "ملغاة" : "مصحَّح"}
                      onClick={() =>
                        setHistory({
                          title: `تصحيحات: ${e.purpose}`,
                          list: e.history,
                        })
                      }
                    />
                  )}
                </TableCell>
                <TableCell>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditing(e)}
                  >
                    <Pencil className="size-3.5" />
                    تصحيح
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      {s.payouts.length > 0 && (
        <div className="border-t">
          <div className="flex items-center gap-2 bg-muted/30 px-4 py-2 text-sm font-semibold">
            <CircleDollarSign className="size-4 text-muted-foreground" />
            تسليم باقي زبائن (نقداً من الدرج)
            <span className="ms-auto font-normal text-muted-foreground">
              المجموع:{" "}
              <Money
                minor={s.payoutsMinor}
                className="font-semibold text-foreground"
              />
            </span>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <Th className="w-20">الوقت</Th>
                <Th>الزبون</Th>
                <Th className="w-44">المبلغ</Th>
                <Th>ملاحظات</Th>
                <Th className="w-28">الحالة</Th>
                <Th className="w-24" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {s.payouts.map((p) => (
                <TableRow
                  key={p.entryId}
                  className={p.voided ? "text-muted-foreground" : undefined}
                >
                  <TableCell>
                    <TimeText iso={p.createdAt} />
                  </TableCell>
                  <TableCell>
                    <div
                      className={
                        p.voided ? "font-medium line-through" : "font-medium"
                      }
                    >
                      {p.customerName}
                    </div>
                    {p.customerPhone && (
                      <div
                        dir="ltr"
                        className="text-end text-xs text-muted-foreground"
                      >
                        {p.customerPhone}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {p.voided ? (
                      <Money minor={p.originalMinor} className="line-through" />
                    ) : (
                      <Money minor={p.paidMinor} className="font-medium" />
                    )}
                    {p.corrected && !p.voided && (
                      <div className="text-xs text-muted-foreground">
                        كان:{" "}
                        <Money
                          minor={p.originalMinor}
                          className="line-through"
                        />
                      </div>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {p.reason || "—"}
                    {p.corrected && p.correctionReason && (
                      <div className="text-xs">
                        سبب التصحيح: {p.correctionReason}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {p.corrected && (
                      <CorrectedBadge label={p.voided ? "ملغاة" : "مصحَّح"} />
                    )}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setFixPayout(p)}
                    >
                      <Pencil className="size-3.5" /> تصحيح
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {c && (
        <PanelFooter className="space-y-3">
          <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
            <Line label="المبلغ في الكشف">
              <Money minor={c.paperMinor} />
            </Line>
            <Line label="مصروفات الصندوق">
              <Money minor={c.expensesMinor} />
            </Line>
            {s.payouts.length > 0 && (
              <Line label="تسليم باقي زبائن">
                <Money minor={c.payoutsMinor} />
              </Line>
            )}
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
                <CorrectedBadge
                  onClick={() =>
                    setHistory({ title: "تصحيحات الإغلاق", list: c.history })
                  }
                />
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => setFixClosing(true)}
              >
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
                صُحّحت مصروفات أو تسليمات باقي هذه الجلسة بعد إغلاقها، فتغيّر
                الفرق من{" "}
                <DiffBadge
                  status={
                    c.recordedDiffMinor < 0
                      ? "shortage"
                      : c.recordedDiffMinor > 0
                        ? "surplus"
                        : "balanced"
                  }
                  minor={c.recordedDiffMinor}
                />{" "}
                (عند التدوين) إلى الفرق الحالي أعلاه. يمكنك تصحيح الإغلاق
                ليتطابق مع الوضع الجديد.
              </span>
            </div>
          )}
        </PanelFooter>
      )}

      <ExpenseDialog
        open={!!editing}
        onOpenChange={(v) => !v && setEditing(null)}
        expense={editing}
        onDone={onChanged}
      />
      <CorrectClosingDialog
        open={fixClosing}
        onOpenChange={setFixClosing}
        closing={c}
        onDone={onChanged}
      />
      <CorrectPayoutDialog
        open={!!fixPayout}
        onOpenChange={(v) => !v && setFixPayout(null)}
        payout={fixPayout}
        onDone={onChanged}
      />
      <HistoryDialog
        open={!!history}
        onOpenChange={(v) => !v && setHistory(null)}
        title={history?.title ?? ""}
        history={history?.list ?? []}
      />
    </Panel>
  );
}
