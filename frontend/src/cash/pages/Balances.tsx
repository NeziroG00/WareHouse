import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, Minus, CircleDollarSign, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Empty, PageHeader, PageSkeleton, Th } from "@/components/common";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { api, errMsg } from "@/cash/api";
import type { CustomerBalance } from "@/cash/api";
import { Money, TimeText } from "@/cash/ui";
import { Panel, PanelHeader } from "@/components/ui/panel";

export default function BalancesPage() {
  const [rows, setRows] = useState<CustomerBalance[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editId, setEditId] = useState(0);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [kind, setKind] = useState<"increase" | "decrease" | "set">("increase");
  const [reason, setReason] = useState("");
  const [_method, setMethod] = useState<"drawer" | "outside">("drawer");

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

  const resetDialog = (
    row?: CustomerBalance,
    nextKind: "increase" | "decrease" | "set" = "increase",
  ) => {
    setEditId(row?.id ?? 0);
    setName(row?.customerName ?? "");
    setPhone(row?.customerPhone ?? "");
    setAmount("");
    setKind(nextKind);
    setReason("");
  };

  const submit = async () => {
    setBusy(true);
    try {
      await api.customerBalances.adjust({
        id: editId,
        customerName: name,
        customerPhone: phone,
        amount,
        kind,
        reason,
      });
      toast.success(
        kind === "decrease"
          ? "تم تسجيل تسديد الباقي"
          : kind === "increase"
            ? "تمت زيادة الباقي"
            : "تم ضبط رصيد الزبون",
      );
      setConfirm(false);
      setOpen(false);
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader title="أرصدة الباقي">
        <Button
          className="bg-emerald-700 hover:bg-emerald-800"
          onClick={() => {
            resetDialog();
            setOpen(true);
          }}
        >
          <Plus className="size-4" /> زبون / باقي جديد
        </Button>
      </PageHeader>

      <Panel>
        <PanelHeader
          title="أرصدة الباقي"
          description="حركات الزبائن المسجلة في الصندوق"
          trailing={
            <span className="tabular font-semibold">{rows.length} زبون</span>
          }
        />
        <div className="p-2">
          {!loaded ? (
            <PageSkeleton variant="table" />
          ) : rows.length === 0 ? (
            <Empty icon={Wallet}>لا توجد أرصدة باقي مسجلة.</Empty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <Th>الزبون</Th>
                  <Th>رقم الهاتف</Th>
                  <Th>الباقي</Th>
                  <Th>آخر تحديث</Th>
                  <Th />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-medium">
                      {r.customerName}
                    </TableCell>
                    <TableCell
                      dir="ltr"
                      className="text-end text-muted-foreground"
                    >
                      {r.customerPhone || "—"}
                    </TableCell>
                    <TableCell>
                      <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 font-semibold text-emerald-800">
                        <Money minor={r.remainingMinor} />
                      </span>
                    </TableCell>
                    <TableCell>
                      <TimeText iso={r.updatedAt} />
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-emerald-700"
                          onClick={() => {
                            resetDialog(r, "decrease");
                            setOpen(true);
                          }}
                        >
                          <Minus className="size-3.5" /> تسديد
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            resetDialog(r, "increase");
                            setOpen(true);
                          }}
                        >
                          <Plus className="size-3.5" /> زيادة
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            resetDialog(r, "set");
                            setOpen(true);
                          }}
                        >
                          <CircleDollarSign className="size-3.5" /> ضبط
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>
      </Panel>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {kind === "decrease"
                ? "تسديد الباقي"
                : kind === "increase"
                  ? "زيادة الباقي"
                  : editId
                    ? "ضبط رصيد الزبون"
                    : "زبون / باقي جديد"}
            </DialogTitle>
            <DialogDescription>
              تُحفظ كل حركة رصيد ولا يمكن حذفها.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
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
              <Label>
                {kind === "decrease"
                  ? "مبلغ التسديد"
                  : kind === "set"
                    ? "الرصيد الجديد"
                    : "المبلغ المضاف"}
              </Label>
              <Input
                dir="ltr"
                inputMode="decimal"
                className="tabular text-start"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
              />
            </div>
            <div className="space-y-1.5">
              <Label>السبب (اختياري)</Label>
              <Input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="مثال: تسديد نقدي"
              />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button
              className="bg-emerald-700 hover:bg-emerald-800"
              disabled={busy}
              onClick={() => setConfirm(true)}
            >
              متابعة
            </Button>
            <Button variant="outline" onClick={() => setOpen(false)}>
              إلغاء
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title="تأكيد حركة الباقي"
        description={`هل تريد ${kind === "decrease" ? "تسديد" : kind === "increase" ? "إضافة" : "ضبط"} مبلغ ${amount || "0"} للزبون «${name || "المحدد"}»؟`}
        confirmLabel="تأكيد وحفظ الرصيد"
        busy={busy}
        onConfirm={submit}
      />
    </div>
  );
}
