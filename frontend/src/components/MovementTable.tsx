import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import type { Movement } from "@/lib/api";
import { DateText, DeltaCell, Empty, Th, TypeBadge } from "./common";

function target(m: Movement): string {
  if (m.type === "out") return m.department || "—";
  if (m.type === "transfer_out") return m.counterpartWarehouse ? `إلى: ${m.counterpartWarehouse}` : "—";
  if (m.type === "transfer_in") return m.counterpartWarehouse ? `من: ${m.counterpartWarehouse}` : "—";
  return "—";
}

export function MovementTable({ rows, compact }: { rows: Movement[]; compact?: boolean }) {
  if (rows.length === 0) return <Empty>لا توجد حركات</Empty>;
  return (
    <Table>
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
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
