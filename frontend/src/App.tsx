import { Events, Window } from "@wailsio/runtime";
import { useEffect, useState, type CSSProperties } from "react";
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
  const [maximized, setMaximized] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);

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

  useEffect(() => {
    Promise.all([Window.IsMaximised(), Window.IsFullscreen()])
      .then(([isMaximized, isFullscreen]) => {
        setMaximized(isMaximized);
        setFullscreen(isFullscreen);
      })
      .catch(() => undefined);

    const unsubMaximized = Events.On("common:WindowMaximise", () => setMaximized(true));
    const unsubUnmaximized = Events.On("common:WindowUnMaximise", () => setMaximized(false));
    const unsubFullscreen = Events.On("common:WindowFullscreen", () => setFullscreen(true));
    const unsubUnfullscreen = Events.On("common:WindowUnFullscreen", () => setFullscreen(false));

    return () => {
      unsubMaximized();
      unsubUnmaximized();
      unsubFullscreen();
      unsubUnfullscreen();
    };
  }, []);

  const toggleMaximize = async () => {
    await Window.ToggleMaximise();
    setMaximized(await Window.IsMaximised().catch(() => false));
  };

  return (
    <DirectionProvider dir="rtl">
      <SettingsProvider>
        <TemplateProvider>
        <div className="flex h-screen flex-col bg-muted/30 text-foreground">
          <header
            className="titlebar flex h-9 shrink-0 items-center border-b border-border bg-background"
            style={{ "--wails-non-client-region": "caption" } as CSSProperties}
          >
            <div className="ms-3 flex min-w-0 items-center gap-2 text-sm font-semibold">
              <img src="/appicon.ico" alt="" className="size-5 shrink-0 object-contain" />
              <span className="truncate">إدارة مخازن المطعم</span>
            </div>

            <nav className="flex h-full items-center px-3">
              <button type="button" className="titlebar-menu">ملف</button>
              <button type="button" className="titlebar-menu">عرض</button>
              <button type="button" className="titlebar-menu">مساعدة</button>
            </nav>

            <div className="ms-auto flex h-full items-stretch">
              <button type="button" className="titlebar-control" title="تصغير" onClick={() => Window.Minimise()} style={{ "--wails-non-client-region": "minimize" } as CSSProperties}><span className="titlebar-minimize" /></button>
              <button type="button" className="titlebar-control" title={maximized ? "استعادة" : "تكبير"} onClick={toggleMaximize} style={{ "--wails-non-client-region": "maximize" } as CSSProperties}>{maximized ? <span className="titlebar-restore" /> : <span className="titlebar-maximize" />}</button>
              <button type="button" className="titlebar-control titlebar-close" title="إغلاق" onClick={() => Window.Close()} style={{ "--wails-non-client-region": "close" } as CSSProperties}><span className="titlebar-close-icon" /></button>
            </div>
          </header>

          <div className="flex min-h-0 flex-1 bg-muted/30 text-foreground">
            <aside className="flex w-60 shrink-0 flex-col gap-1 border-e bg-background p-3">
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
