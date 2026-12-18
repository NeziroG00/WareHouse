import { useEffect, useState, type ReactNode } from "react";
import { useAppActions } from "@/lib/context";
import { AlertTriangle, Bell, PackageX } from "lucide-react";
import { toast } from "sonner";
import { Empty, MovementTable, PageHeader } from "@/components/common";
import { Panel, PanelHeader, Button } from "@/components/ui";
import { api, errMsg, type Dashboard, type Item } from "@/lib/api";

type StatTone = "neutral" | "bad" | "warn";

function Stat({ label, value, tone = "neutral" }: { label: string; value: number; tone?: StatTone }) {
  const color = tone === "bad" ? "text-red-600" : tone === "warn" ? "text-amber-600" : "";
  return (
    <Panel>
      <PanelHeader title={label} />
      <div className="px-4 pb-4 pt-2">
        <div className={`tabular text-3xl font-bold ${color}`}>{value}</div>
      </div>
    </Panel>
  );
}

function AlertList({ title, icon, tone, items }: { title: string; icon: ReactNode; tone: string; items: Item[] }) {
  return (
    <Panel>
      <PanelHeader
        title={
          <>
            {title}{" "}
            <span className="tabular text-muted-foreground">({items.length})</span>
          </>
        }
        icon={<span className={tone}>{icon}</span>}
      />
      <div className="px-4 pb-4">
        {items.length === 0 ? (
          <Empty icon={Bell}>لا توجد تنبيهات</Empty>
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
      </div>
    </Panel>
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

  const { openMovement, goTo } = useAppActions();

  if (!d) return <div className="text-muted-foreground">جارٍ التحميل…</div>;

  return (
    <div>
      <PageHeader title="لوحة التحكم">
        <Button onClick={() => openMovement()}>حركة جديدة</Button>
        <Button variant="outline" onClick={() => goTo("inventory")}>بدء الجرد</Button>
        <Button variant="outline" onClick={() => goTo("items")}>الأصناف والأرصدة</Button>
        <Button variant="outline" onClick={() => goTo("reports")}>التقارير</Button>
      </PageHeader>
      <div className="mb-5 grid grid-cols-2 gap-4 md:grid-cols-6">
        <Stat label="الأصناف النشطة" value={d.itemCount} />
        <Stat label="المستودعات" value={d.warehouseCount} />
        <Stat label="الأقسام" value={d.departmentCount} />
        <Stat label="أصناف في العجز" value={d.low.length} tone={d.low.length > 0 ? "bad" : "neutral"} />
        <Stat label="قارب على النفاد" value={d.near.length} tone={d.near.length > 0 ? "warn" : "neutral"} />
        <Stat label="متبقٍّ عند الأقسام" value={d.sectionPending} tone={d.sectionPending > 0 ? "warn" : "neutral"} />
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

      <Panel>
        <PanelHeader title="آخر الحركات" trailing={<span className="tabular text-muted-foreground">{d.recent.length} حركة</span>} />
        <div className="p-2">
          <MovementTable rows={d.recent} compact />
        </div>
      </Panel>
    </div>
  );
}
