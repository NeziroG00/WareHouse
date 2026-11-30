import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, PackageX } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api, errMsg, type Dashboard, type Item } from "@/lib/api";
import { MovementTable } from "@/components/MovementTable";
import { Empty, PageHeader } from "@/components/common";

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <Card>
      <CardContent className="pt-6">
        <div className="text-sm text-muted-foreground">{label}</div>
        <div className="tabular mt-1 text-3xl font-bold">{value}</div>
      </CardContent>
    </Card>
  );
}

function AlertList({ title, icon, tone, items }: { title: string; icon: ReactNode; tone: string; items: Item[] }) {
  return (
    <Card>
      <CardHeader className="flex-row items-center gap-2 space-y-0">
        <span className={tone}>{icon}</span>
        <CardTitle className="text-base">
          {title} <span className="tabular text-muted-foreground">({items.length})</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <Empty>لا توجد تنبيهات</Empty>
        ) : (
          <ul className="max-h-72 divide-y overflow-auto">
            {items.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                <div>
                  <div className="font-medium">{i.name}</div>
                  <div className="text-xs text-muted-foreground">{i.warehouseName}</div>
                </div>
                <div className="text-end">
                  <div className={tone}>الرصيد: {i.balanceText}</div>
                  <div className="text-xs text-muted-foreground">الحد الأدنى: {i.minText}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export default function DashboardPage() {
  const [d, setD] = useState<Dashboard | null>(null);

  useEffect(() => {
    api.dashboard
      .get()
      .then(setD)
      .catch((e) => toast.error(errMsg(e)));
  }, []);

  if (!d) return <div className="text-muted-foreground">جارٍ التحميل…</div>;

  return (
    <div>
      <PageHeader title="لوحة التحكم" />
      <div className="mb-5 grid grid-cols-3 gap-4">
        <Stat label="الأصناف النشطة" value={d.itemCount} />
        <Stat label="المستودعات" value={d.warehouseCount} />
        <Stat label="الأقسام" value={d.departmentCount} />
      </div>

      <div className="mb-5 grid grid-cols-2 gap-4">
        <AlertList title="تنبيهات العجز" icon={<PackageX className="size-5" />} tone="text-red-600" items={d.low} />
        <AlertList
          title="قارب على النفاد"
          icon={<AlertTriangle className="size-5" />}
          tone="text-amber-600"
          items={d.near}
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">آخر الحركات</CardTitle>
        </CardHeader>
        <CardContent>
          <MovementTable rows={d.recent} compact />
        </CardContent>
      </Card>
    </div>
  );
}
