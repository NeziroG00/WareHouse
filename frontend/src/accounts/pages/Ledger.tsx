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
import { Money, TimeText } from "@/cash/ui";

export default function AccountsLedgerPage() {
  const [rows, setRows] = useState<CustomerBalance[]>([]);
  useEffect(() => {
    void api.customerBalances
      .list()
      .then(setRows)
      .catch((e) => toast.error(errMsg(e)));
  }, []);

  const entries = rows.flatMap((b) =>
    b.entries.map((e) => ({
      ...e,
      customerName: b.customerName,
      customerPhone: b.customerPhone,
    })),
  );

  return (
    <div>
      <PageHeader title="سجل الحركات" />
      <Panel>
        <PanelHeader
          title="حركات الحسابات"
          description="كل حركة رصيد محفوظة ولا يمكن حذفها"
        />
        {entries.length === 0 ? (
          <Empty>لا توجد حركات حسابات مسجلة.</Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <Th>الزبون</Th>
                <Th>الوقت</Th>
                <Th>الحركة</Th>
                <Th>التغير</Th>
                <Th>الرصيد بعد الحركة</Th>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((e) => (
                <TableRow key={`${e.balanceId}-${e.id}`}>
                  <TableCell>
                    <div className="font-medium">{e.customerName}</div>
                    {e.customerPhone && (
                      <div
                        dir="ltr"
                        className="text-xs text-muted-foreground text-end"
                      >
                        {e.customerPhone}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <TimeText iso={e.createdAt} />
                  </TableCell>
                  <TableCell>
                    {e.kind === "decrease"
                      ? "تسديد"
                      : e.kind === "increase"
                        ? "زيادة"
                        : e.kind === "correction"
                          ? "تصحيح تسديد"
                          : "ضبط رصيد"}
                  </TableCell>
                  <TableCell>
                    <Money minor={Math.abs(e.deltaMinor)} />
                  </TableCell>
                  <TableCell>
                    <Money minor={e.remainingAfterMinor} />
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
