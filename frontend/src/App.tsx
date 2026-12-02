import { useEffect, useState } from "react";
import { DirectionProvider } from "@radix-ui/react-direction";
import {
  ArrowLeftRight,
  BarChart3,
  ClipboardCheck,
  FileText,
  LayoutDashboard,
  Package,
  Plus,
  Settings,
  Warehouse,
} from "lucide-react";
import { Toaster } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { MovementDialog } from "@/components/MovementDialog";
import { StartupAlert } from "@/components/StartupAlert";
import { SettingsProvider } from "@/lib/settings";
import { TemplateProvider } from "@/lib/template";
import type { MoveKind } from "@/lib/api";
import { cn } from "@/lib/utils";
import DashboardPage from "@/pages/Dashboard";
import ReportsPage from "@/pages/Reports";
import InventoryPage from "@/pages/Inventory";
import ItemsPage from "@/pages/Items";
import LookupsPage from "@/pages/Lookups";
import MovementsPage from "@/pages/Movements";
import PrintTemplatePage from "@/pages/PrintTemplate";
import SettingsPage from "@/pages/Settings";
import { AdminMode } from "@/components/AdminMode";

type PageKey = "dashboard" | "items" | "movements" | "inventory" | "reports" | "lookups" | "template" | "settings";

const NAV: { key: PageKey; label: string; icon: typeof Package }[] = [
  { key: "dashboard", label: "لوحة التحكم", icon: LayoutDashboard },
  { key: "items", label: "الأصناف والأرصدة", icon: Package },
  { key: "movements", label: "سجل الحركات", icon: ArrowLeftRight },
  { key: "inventory", label: "الجرد", icon: ClipboardCheck },
  { key: "reports", label: "التقارير", icon: BarChart3 },
  { key: "lookups", label: "المستودعات والأقسام", icon: Warehouse },
  { key: "template", label: "قالب الطباعة", icon: FileText },
  { key: "settings", label: "الإعدادات", icon: Settings },
];

export default function App() {
  const [page, setPage] = useState<PageKey>("dashboard");
  const [nonce, setNonce] = useState(0); // يعيد تحميل الصفحة الحالية بعد أي حركة
  const [move, setMove] = useState<{ open: boolean; kind: MoveKind; itemId?: number }>({ open: false, kind: "in" });
  const [adminActive, setAdminActive] = useState(false);

  const openMove = (kind: MoveKind = "in", itemId?: number) => setMove({ open: true, kind, itemId });

  // اختصارات لوحة المفاتيح: Ctrl+N حركة جديدة، Ctrl+1…8 للتنقل بين الصفحات.
  // نستخدم e.code (موضع المفتاح) لا e.key حتى تعمل مع لوحة المفاتيح العربية أيضاً.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      const isN = e.code === "KeyN";
      const digit = /^Digit([1-8])$/.exec(e.code);
      if (!isN && !digit) return;
      e.preventDefault();
      if (document.querySelector('[role="dialog"]')) return; // لا نتدخل وفي نافذة مفتوحة
      if (isN) setMove({ open: true, kind: "in" });
      else if (digit) setPage(NAV[Number(digit[1]) - 1].key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <DirectionProvider dir="rtl">
      <SettingsProvider>
        <TemplateProvider>
        <div className="flex h-screen bg-muted/30 text-foreground">
          <aside className="flex w-60 shrink-0 flex-col gap-1 border-e bg-background p-3">
            <div className="flex items-center gap-2 px-2 pb-3 pt-1">
              <img src="/appicon.ico" alt="" className="size-8 shrink-0 object-contain" />
              <div className="text-lg font-bold">إدارة مخازن المطعم</div>
            </div>
            <Button className="mb-3" onClick={() => openMove()} title="Ctrl+N">
              <Plus className="size-4" /> حركة 
              <span dir="ltr" className="ms-auto text-xs opacity-70">
                Ctrl+N
              </span>
            </Button>
            {NAV.map(({ key, label, icon: Icon }, idx) => (
              <button
                key={key}
                type="button"
                title={`Ctrl+${idx + 1}`}
                onClick={() => setPage(key)}
                className={cn(
                  "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                  page === key
                    ? "bg-accent font-semibold"
                    : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                )}
              >
                <Icon className="size-4" />
                {label}
                <span dir="ltr" className="ms-auto text-xs opacity-50">
                  Ctrl+{idx + 1}
                </span>
              </button>
            ))}
          </aside>

          <main className="flex-1 overflow-auto p-6">
            {page === "dashboard" && <DashboardPage key={nonce} />}
            {page === "items" && <ItemsPage key={nonce} onMove={openMove} />}
            {page === "movements" && <MovementsPage key={nonce} adminActive={adminActive} />}
            {page === "inventory" && <InventoryPage key={nonce} />}
            {page === "reports" && <ReportsPage key={nonce} />}
            {page === "lookups" && <LookupsPage key={nonce} />}
            {page === "template" && <PrintTemplatePage />}
            {page === "settings" && <SettingsPage />}
          </main>
        </div>

        <MovementDialog
          open={move.open}
          onOpenChange={(open) => setMove((m) => ({ ...m, open }))}
          kind={move.kind}
          itemId={move.itemId}
          onDone={() => setNonce((n) => n + 1)}
        />
        <StartupAlert />
        <AdminMode onStatus={setAdminActive} />
        <Toaster position="top-center" dir="rtl" richColors />
        </TemplateProvider>
      </SettingsProvider>
    </DirectionProvider>
  );
}
