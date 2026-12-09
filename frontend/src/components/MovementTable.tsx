import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import type { Movement } from "@/lib/api";
import { DateText, DeltaCell, Empty, Th, TypeBadge } from "./common";
import { api, errMsg } from "@/lib/api";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ArrowLeftRight } from "lucide-react";
import { useAppActions } from "@/lib/appActions";

function target(m: Movement): string {
  if (m.type === "out") return m.department || "—";
  if (m.type === "transfer_out") return m.counterpartWarehouse ? `إلى: ${m.counterpartWarehouse}` : "—";
  if (m.type === "transfer_in") return m.counterpartWarehouse ? `من: ${m.counterpartWarehouse}` : "—";
  return "—";
}

export function MovementTable({ rows, compact, adminActive = false, onChanged }: { rows: Movement[]; compact?: boolean; adminActive?: boolean; onChanged?: () => void }) {
  const { openMovement } = useAppActions();
  if (rows.length === 0) return (
    <Empty
      icon={ArrowLeftRight}
      action={!compact ? { label: "تسجيل حركة", onClick: openMovement } : undefined}
    >لا توجد حركات</Empty>
  );
  return (
    <Table stickyHeader={!compact}>
      <TableHeader>
        <TableRow>
          <Th>التاريخ والوقت</Th>
          <Th>الصنف</Th>
          <Th>المستودع</Th>
          <Th>النوع</Th>
          <Th>الكمية</Th>
          <Th>القسم / الجهة</Th>
          {!compact && <Th>الرصيد بعد الحركة</Th>}
          {!compact && <Th>ملاحظة</Th>}
          {!compact && adminActive && <Th>إجراء إداري</Th>}
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((m) => (
          <TableRow key={m.id}>
            <TableCell>
              <DateText iso={m.createdAt} />
            </TableCell>
            <TableCell className="font-medium">{m.itemName}</TableCell>
            <TableCell>{m.warehouseName}</TableCell>
            <TableCell>
              <TypeBadge type={m.type} />
            </TableCell>
            <TableCell>
              <DeltaCell delta={m.delta} text={m.deltaText} />
            </TableCell>
            <TableCell>{target(m)}</TableCell>
            {!compact && <TableCell className="text-muted-foreground">{m.balanceAfterText}</TableCell>}
            {!compact && <TableCell className="max-w-48 truncate text-muted-foreground">{m.note || "—"}</TableCell>}
            {!compact && adminActive && (
              <TableCell className="flex gap-1">
                <Button size="sm" variant="outline" onClick={async () => { try { await api.movements.correct(m.id); toast.success("تم التصحيح"); onChanged?.(); } catch(e) { toast.error(errMsg(e)); } }}>تعديل/تصحيح</Button>
                <Button size="sm" variant="destructive" onClick={async () => { try { await api.movements.adminDelete(m.id); toast.success("تم الحذف"); onChanged?.(); } catch(e) { toast.error(errMsg(e)); } }}>حذف</Button>
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
