import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PageHeader, Empty } from "@/components/common";
import { Panel, PanelHeader } from "@/components/ui/panel";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Th } from "@/components/common";
import { api, errMsg, type CustomerBalance } from "@/cash/api";
import { Money } from "@/cash/ui";

export default function AccountsReportsPage() {
  const [rows, setRows] = useState<CustomerBalance[]>([]);
  useEffect(() => {
    void api.customerBalances
      .list()
      .then(setRows)
      .catch((e) => toast.error(errMsg(e)));
  }, []);
  const withDebt = rows.filter((r) => r.remainingMinor > 0);
  const total = rows.reduce((sum, r) => sum + r.remainingMinor, 0);

  return (
    <div>
      <PageHeader title="تقارير الحسابات" />
      <Panel>
        <PanelHeader
          title="إجمالي الأرصدة"
          description="قيمة الأرصدة الموجبة على الزبائن أو الباقية لهم حسب دفترك الحالي"
          trailing={<Money minor={total} className="font-bold" />}
        />
        {withDebt.length === 0 ? (
          <Empty>لا توجد أرصدة حالية.</Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <Th>الزبون</Th>
                <Th>رقم الهاتف</Th>
                <Th>الرصيد</Th>
              </TableRow>
            </TableHeader>
            <TableBody>
              {withDebt.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">
                    {r.customerName}
                  </TableCell>
                  <TableCell dir="ltr" className="text-end">
                    {r.customerPhone || "—"}
                  </TableCell>
                  <TableCell>
                    <Money minor={r.remainingMinor} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </div>
  );
}
