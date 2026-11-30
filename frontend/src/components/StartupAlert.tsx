import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, PackageX } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api, type Item } from "@/lib/api";

const MAX_SHOWN = 6;

function Group({ title, tone, icon, items }: { title: string; tone: string; icon: ReactNode; items: Item[] }) {
  if (items.length === 0) return null;
  return (
    <div>
      <div className={`mb-1.5 flex items-center gap-2 text-sm font-semibold ${tone}`}>
        {icon}
        {title} ({items.length})
      </div>
      <ul className="divide-y rounded-md border text-sm">
        {items.slice(0, MAX_SHOWN).map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-3 px-3 py-2">
            <span>
              {i.name} <span className="text-xs text-muted-foreground">— {i.warehouseName}</span>
            </span>
            <span className={tone}>{i.balanceText}</span>
          </li>
        ))}
        {items.length > MAX_SHOWN && (
          <li className="px-3 py-2 text-xs text-muted-foreground">
            و {items.length - MAX_SHOWN} أصناف أخرى في لوحة التحكم
          </li>
        )}
      </ul>
    </div>
  );
}

/** تنبيه يظهر مرة واحدة عند فتح البرنامج إذا وُجدت أصناف في العجز أو قاربت على النفاد. */
export function StartupAlert() {
  const [open, setOpen] = useState(false);
  const [low, setLow] = useState<Item[]>([]);
  const [near, setNear] = useState<Item[]>([]);
  const checked = useRef(false);

  useEffect(() => {
    if (checked.current) return;
    checked.current = true;
    api.dashboard
      .get()
      .then((d) => {
        setLow(d.low);
        setNear(d.near);
        if (d.low.length + d.near.length > 0) setOpen(true);
      })
      .catch(() => {
        /* التنبيه اختياري؛ لا نزعج المستخدم بخطأ هنا */
      });
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-lg">
        <DialogHeader className="sm:text-start">
          <DialogTitle>تنبيه المخزون</DialogTitle>
          <DialogDescription>هناك أصناف تحتاج إلى انتباهك قبل بدء العمل.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Group title="عجز" tone="text-red-600" icon={<PackageX className="size-4" />} items={low} />
          <Group
            title="قارب على النفاد"
            tone="text-amber-600"
            icon={<AlertTriangle className="size-4" />}
            items={near}
          />
        </div>
        <DialogFooter className="sm:justify-start">
          <Button onClick={() => setOpen(false)}>حسناً</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
