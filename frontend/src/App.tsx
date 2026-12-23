import { LoginPage } from "@/components/LoginPage";
import { LockScreen } from "@/components/LockScreen";
import { applyTheme, loadTheme, startThemeWatcher } from "@/lib/theme";
import { Status } from "../bindings/warehouse-app/internal/services/lockservice";
import { localRFC3339 } from "@/lib/time";
import { loadAccessFlags } from "@/lib/access";
import { Events, Window } from "@wailsio/runtime";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { DirectionProvider } from "@radix-ui/react-direction";
import { toast } from "sonner";
import {
  ArrowLeftRight,
  BarChart3,
  CalendarDays,
  CircleDollarSign,
  ClipboardCheck,
  FileText,
  Receipt,
  History,
  LayoutDashboard,
  BookOpenText,
  ClipboardList,
  Users,
  Package,
  Warehouse,
  Settings,
  Wallet,
  Plus,
  Lock as LockIcon,
  Undo2,
} from "lucide-react";
import { Button, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Toaster } from "@/components/ui";
import { AdminMode, GUIDE_PROMPT_ENABLED, GuidePrompt, Kbd, StartupAlert } from "@/components/common";
import { MovementDialog } from "@/components/MovementDialog";
import { ImagePrintShortcut } from "@/components/ImagePrintShortcut";
import { AppActionsProvider, SettingsProvider, TemplateProvider, type PageKey } from "@/lib/context";
import type { MoveKind } from "@/lib/api";
import { cn } from "@/lib/shared";
import DashboardPage from "@/pages/Dashboard";
import ReportsPage from "@/pages/Reports";
import InventoryPage from "@/pages/Inventory";
import ItemsPage from "@/pages/Items";
import LookupsPage from "@/pages/Lookups";
import MovementsPage from "@/pages/Movements";
import PrintTemplatePage, { ReceiptTemplatePage } from "@/pages/PrintTemplate";
import SettingsPage from "@/pages/Settings";
import ReturnsPage from "@/pages/Returns";
// وحدة الصندوق (BoxMUT سابقاً): كل شيء في src/cash
import { CashSettingsProvider } from "@/cash/ui";
import { CloseDialog as CashCloseDialog, ExpenseDialog as CashExpenseDialog } from "@/cash/components/SessionDialogs";
import CashCorrectionsPage from "@/cash/pages/Corrections";
import CashCurrentPage from "@/cash/pages/Current";
import CashDaysPage from "@/cash/pages/Days";
import CashReportsPage from "@/cash/pages/Reports";
import BalancesPage, { requestNewAccount } from "@/cash/pages/Balances";
// صفحات الحسابات والذمم
import { AccountsLedgerPage, AccountsReportsPage } from "@/accounts/Pages";

type AppModule = "stock" | "cash" | "accounts";

const SHORTCUT_GROUPS: { title: string; items: [string, string][] }[] = [
  {
    title: "عام",
    items: [
      ["Ctrl+/", "عرض هذه القائمة"],
      ["F11", "ملء الشاشة"],
      ["Esc", "الخروج من ملء الشاشة"],
      ["Ctrl+Shift+1 / 2 / 3", "تبديل بين المخزن والصندوق والذمم"],
    ],
  },
  {
    title: "المخزن",
    items: [
      ["Ctrl+N", "حركة جديدة"],
      ["Ctrl+1 … 8", "التنقل بين الصفحات"],
    ],
  },
  {
    title: "الصندوق",
    items: [
      ["Ctrl+M", "تسجيل مصروف"],
      ["Ctrl+E", "إغلاق الجلسة"],
    ],
  },
  {
    title: "الذمم",
    items: [
      ["Ctrl+D", "حساب جديد"],
      ["Ctrl+F", "البحث في الحسابات"],
    ],
  },
];

// يعتمد التنقل بين الوحدتين على الصفحة النشطة، ويمنع اختلاط أقسام المخزن والصندوق.
const isCashPage = (key: PageKey) => key.startsWith("cash");
const isAccountsPage = (key: PageKey) => key.startsWith("accounts");

/** أزرار الوحدات داخل القائمة الجانبية في وضع ملء الشاشة: صف أفقي بالأيقونات، والقسم النشط يُظهر اسمه. */
function ModuleSwitch({
  active,
  onSwitch,
}: {
  active: string;
  onSwitch: (m: "stock" | "cash" | "accounts") => void;
}) {
  const items = [
    { key: "stock", label: "المخزن", Icon: Warehouse },
    { key: "cash", label: "الصندوق", Icon: Wallet },
    { key: "accounts", label: "الذمم", Icon: CircleDollarSign },
  ] as const;
  return (
    <div className="sidebar-module-switch" role="group" aria-label="الوحدات">
      {items.map(({ key, label, Icon }) => {
        const on = active === key;
        return (
          <button
            key={key}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={on}
            className={cn(on && "active")}
            onClick={() => onSwitch(key)}
          >
            <Icon className="size-4 shrink-0" />
            {on && <span className="truncate">{label}</span>}
          </button>
        );
      })}
    </div>
  );
}

function AppShell() {
  const [page, setPage] = useState<PageKey>("dashboard");
  const [activeModule, setActiveModule] = useState<AppModule>("stock");
  const [nonce, setNonce] = useState(0); // يعيد تحميل الصفحة الحالية بعد أي حركة
  const [move, setMove] = useState<{
    open: boolean;
    kind: MoveKind;
    itemId?: number;
  }>({ open: false, kind: "in" });
  const [adminActive, setAdminActive] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const fullscreenRef = useRef(false);
  const [cashExpenseOpen, setCashExpenseOpen] = useState(false);
  const [cashCloseOpen, setCashCloseOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [cashVersion, setCashVersion] = useState(0); // يتغيّر بعد أي تسجيل أو إغلاق في الصندوق

  const openMove = (kind: MoveKind = "in", itemId?: number) =>
    setMove({ open: true, kind, itemId });

  const switchModule = (module: AppModule) => {
    setActiveModule(module);
    if (module === "stock") setPage("dashboard");
    else if (module === "cash") setPage("cashCurrent");
    else setPage("accountsCustomers");
  };

  // فتح نافذة «حساب جديد» في الذمم، مع الانتقال إليها إن لم تكن مفتوحة.
  const openNewAccount = () => {
    setActiveModule("accounts");
    setPage("accountsCustomers");
    requestNewAccount();
  };

  // اختصارات لوحة المفاتيح: نستخدم e.code لتعمل مع لوحة المفاتيح العربية.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;

      // Ctrl+/ يعرض قائمة الاختصارات (يُغلقها إن كانت مفتوحة)
      if (e.code === "Slash" && !e.shiftKey) {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
        return;
      }

      // تبديل الوحدات باختصار منفصل لا يتعارض مع تنقل الصفحات.
      if (
        e.shiftKey &&
        (e.code === "Digit1" || e.code === "Digit2" || e.code === "Digit3")
      ) {
        e.preventDefault();
        if (document.querySelector('[role="dialog"]')) return;
        switchModule(
          e.code === "Digit1"
            ? "stock"
            : e.code === "Digit2"
              ? "cash"
              : "accounts",
        );
        return;
      }

      if (e.shiftKey) return;
      const isN = e.code === "KeyN";
      const isM = e.code === "KeyM";
      const isE = e.code === "KeyE";
      const isD = e.code === "KeyD";
      if (!isN && !isM && !isE && !isD) return;
      e.preventDefault();
      if (document.querySelector('[role="dialog"]')) return;
      if (isD) {
        openNewAccount();
      } else if (isN) {
        setActiveModule("stock");
        setMove({ open: true, kind: "in" });
      } else if (isM) {
        setActiveModule("cash");
        setCashExpenseOpen(true);
      } else if (isE) {
        setActiveModule("cash");
        setCashCloseOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeModule]);

  useEffect(() => {
    Promise.all([Window.IsMaximised(), Window.IsFullscreen()])
      .then(([isMaximized, isFullscreen]) => {
        setMaximized(isMaximized);
        setFullscreen(isFullscreen);
      })
      .catch(() => undefined);

    const unsubMaximized = Events.On("common:WindowMaximise", () =>
      setMaximized(true),
    );
    const unsubUnmaximized = Events.On("common:WindowUnMaximise", () =>
      setMaximized(false),
    );
    const unsubFullscreen = Events.On("common:WindowFullscreen", () =>
      setFullscreen(true),
    );
    const unsubUnfullscreen = Events.On("common:WindowUnFullscreen", () =>
      setFullscreen(false),
    );

    return () => {
      unsubMaximized();
      unsubUnmaximized();
      unsubFullscreen();
      unsubUnfullscreen();
    };
  }, []);


  // عند دخول ملء الشاشة يختفي الشريط، فننبّه مرة واحدة إلى طريقة الخروج.
  useEffect(() => {
    if (fullscreen && !fullscreenRef.current)
      toast.info("ملء الشاشة: اضغط F11 أو Esc للخروج");
    fullscreenRef.current = fullscreen;
  }, [fullscreen]);

  // Esc يُنهي ملء الشاشة (إلا إن كانت نافذة حوار مفتوحة فهي تحتفظ بـ Esc لنفسها).
  useEffect(() => {
    if (!fullscreen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector('[role="dialog"]'))
        return;
      void Window.UnFullscreen();
    };
    window.addEventListener("keydown", onEsc);
    return () => window.removeEventListener("keydown", onEsc);
  }, [fullscreen]);

  const toggleMaximize = async () => {
    await Window.ToggleMaximise();
    setMaximized(await Window.IsMaximised().catch(() => false));
  };

  // احتياط للنقر المزدوج: السحب والتكبير الأصليان يتولاهما النظام (app-region)،
  // وهذا المعالج يعمل فقط إن وصل الحدث إلى الواجهة (لينكس).
  const onTitlebarDoubleClick = (e: MouseEvent<HTMLElement>) => {
    if ((e.target as HTMLElement).closest(".titlebar-control, .titlebar-menu"))
      return;
    void toggleMaximize();
  };

  const navItem = (key: PageKey, label: string, Icon: typeof Package) => (
    <button
      key={key}
      type="button"
      onClick={() => {
        // القوالب والإعدادات مشتركة بين الوحدات، فلا تغيّر الوحدة الحالية
        if (key !== "template" && key !== "receiptTemplate" && key !== "settings") {
          setActiveModule(
            isAccountsPage(key)
              ? "accounts"
              : isCashPage(key)
                ? "cash"
                : "stock",
          );
        }
        setPage(key);
      }}
      className={cn(
        "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
        page === key
          ? "bg-accent font-semibold"
          : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
      )}
      data-active={page === key}
    >
      <Icon className="size-4" />
      {label}
    </button>
  );

  useEffect(() => {
    document.documentElement.dataset.module = activeModule;
  }, [activeModule]);

  const NAV: { key: PageKey; label: string; icon: typeof Package }[] = [
    { key: "dashboard", label: "لوحة التحكم", icon: LayoutDashboard },
    { key: "items", label: "الأصناف والأرصدة", icon: Package },
    { key: "movements", label: "سجل الحركات", icon: ArrowLeftRight },
    { key: "returns", label: "الترجيع", icon: Undo2 },
    { key: "inventory", label: "الجرد", icon: ClipboardCheck },
    { key: "reports", label: "التقارير", icon: BarChart3 },
    { key: "lookups", label: "المستودعات والأقسام", icon: Warehouse },
    { key: "template", label: "قالب الطباعة", icon: FileText },
    { key: "receiptTemplate", label: "قالب الفواتير", icon: Receipt },
    { key: "settings", label: "الإعدادات", icon: Settings },
  ];

  const CASH_NAV: { key: PageKey; label: string; icon: typeof Package }[] = [
    { key: "cashCurrent", label: "الجلسة الحالية", icon: Wallet },
    { key: "cashDays", label: "سجل الأيام", icon: CalendarDays },
    { key: "cashReports", label: "تقارير الصندوق", icon: BarChart3 },
    { key: "cashCorrections", label: "سجل التصحيحات", icon: History },
  ];

  const ACCOUNTS_NAV: { key: PageKey; label: string; icon: typeof Package }[] =
    [
      { key: "accountsCustomers", label: "الزبائن والأرصدة", icon: Users },
      { key: "accountsLedger", label: "سجل الحركات", icon: BookOpenText },
      { key: "accountsReports", label: "التقارير", icon: ClipboardList },
    ];



  return (
    <DirectionProvider dir="rtl">
      <SettingsProvider>
        <CashSettingsProvider>
          <TemplateProvider>
            <AppActionsProvider
              value={{
                openMovement: () => openMove(),
                openCashExpense: () => setCashExpenseOpen(true),
                openCashClose: () => setCashCloseOpen(true),
                goTo: (nextPage) => {
                  // صفحات الإعدادات والقوالب مشتركة بين الوحدات، فلا تغيّر الوحدة الحالية
                  if (nextPage === "template" || nextPage === "receiptTemplate" || nextPage === "settings") {
                    setPage(nextPage);
                    return;
                  }
                  setActiveModule(
                    isAccountsPage(nextPage)
                      ? "accounts"
                      : isCashPage(nextPage)
                        ? "cash"
                        : "stock",
                  );
                  setPage(nextPage);
                },
              }}
            >
              <div className="window-shell flex flex-col bg-muted/30 text-foreground">
                {!fullscreen && (
                  <header
                    className="titlebar flex h-10 shrink-0 items-center border-b border-border bg-background"
                    onDoubleClick={onTitlebarDoubleClick}
                  >
                    <div className="ms-3 flex min-w-0 items-center gap-2 text-sm font-semibold">
                      <img
                        src="/appicon.ico"
                        alt=""
                        className="size-5 shrink-0 rounded-[5px] object-contain"
                        draggable={false}
                      />
                      <span className="truncate font-bold">WareHouse</span>
                    </div>

                    <nav
                      className="module-switch ms-4 flex h-8 items-center rounded-lg border border-border bg-muted/60 p-1"
                      aria-label="الوحدات"
                    >
                      <button
                        type="button"
                        className={cn(
                          "titlebar-module",
                          activeModule === "stock" && "active",
                        )}
                        onClick={() => switchModule("stock")}
                      >
                        <Warehouse className="size-4" />
                        المخزن
                      </button>
                      <button
                        type="button"
                        className={cn(
                          "titlebar-module",
                          activeModule === "cash" && "active",
                        )}
                        onClick={() => switchModule("cash")}
                      >
                        <Wallet className="size-4" />
                        الصندوق
                      </button>
                      <button
                        type="button"
                        className={cn(
                          "titlebar-module",
                          activeModule === "accounts" && "active",
                        )}
                        onClick={() => switchModule("accounts")}
                      >
                        <CircleDollarSign className="size-4" />
                        الحسابات
                      </button>
                    </nav>

                    <div className="titlebar-controls ms-auto flex h-full items-center">
                      <button
                        type="button"
                        className="titlebar-control"
                        title="تصغير"
                        onClick={() => Window.Minimise()}
                      >
                        <span className="titlebar-minimize" />
                      </button>
                      <button
                        type="button"
                        className="titlebar-control"
                        title={maximized ? "استعادة" : "تكبير"}
                        onClick={toggleMaximize}
                      >
                        {maximized ? (
                          <span className="titlebar-restore" />
                        ) : (
                          <span className="titlebar-maximize" />
                        )}
                      </button>
                      <button
                        type="button"
                        className="titlebar-control titlebar-close"
                        title="إغلاق"
                        onClick={() => Window.Close()}
                      >
                        <span className="titlebar-close-icon" />
                      </button>
                    </div>
                  </header>
                )}

                <div className="flex min-h-0 flex-1 bg-muted/30 text-foreground">
                  <aside className="sidebar flex w-60 shrink-0 flex-col gap-1 overflow-y-auto border-e p-3">
                    {activeModule === "stock" ? (
                      <>
                        <div className="sidebar-brand mb-2 flex items-center gap-3 rounded-xl px-2 py-2">
                          <div className="brand-mark grid size-10 place-items-center overflow-hidden rounded-xl">
                            <img
                              src="/warehouse-mark.png"
                              alt=""
                              className="size-10 object-contain"
                              draggable={false}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold">المخزن</div>
                            <div className="text-xs text-muted-foreground">
                              إدارة الأصناف والحركات
                            </div>
                          </div>
                        </div>
                        {fullscreen && <ModuleSwitch active={activeModule} onSwitch={switchModule} />}
                        <Button
                          className="mb-1"
                          onClick={() => openMove()}
                          title="Ctrl+N"
                        >
                          <Plus className="size-4" /> حركة
                          <Kbd>Ctrl+N</Kbd>
                        </Button>
                        {NAV.slice(0, 6).map(({ key, label, icon }) =>
                          navItem(key, label, icon),
                        )}
                      </>
                    ) : activeModule === "cash" ? (
                      <>
                        <div className="sidebar-brand mb-2 flex items-center gap-3 rounded-xl px-2 py-2">
                          <div className="brand-mark grid size-10 place-items-center overflow-hidden rounded-xl">
                            <img
                              src="/cash-mark.png"
                              alt=""
                              className="size-9 object-contain"
                              draggable={false}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold">الصندوق</div>
                            <div className="text-xs text-muted-foreground">
                              الجلسات والمصروفات
                            </div>
                          </div>
                        </div>
                        {fullscreen && <ModuleSwitch active={activeModule} onSwitch={switchModule} />}
                        <Button
                          onClick={() => setCashExpenseOpen(true)}
                          title="Ctrl+M"
                        >
                          <Plus className="size-4" /> مصروف صندوق
                          <Kbd>Ctrl+M</Kbd>
                        </Button>
                        <Button
                          className="mb-1"
                          variant="outline"
                          onClick={() => setCashCloseOpen(true)}
                          title="Ctrl+E"
                        >
                          <LockIcon className="size-4" /> إغلاق الجلسة
                          <Kbd>Ctrl+E</Kbd>
                        </Button>
                        {CASH_NAV.map(({ key, label, icon }) =>
                          navItem(key, label, icon),
                        )}
                      </>
                    ) : (
                      <>
                        <div className="sidebar-brand mb-2 flex items-center gap-3 rounded-xl px-2 py-2">
                          <div className="brand-mark grid size-10 place-items-center overflow-hidden rounded-xl">
                            <img
                              src="/debts-mark.png"
                              alt=""
                              className="size-9 object-contain"
                              draggable={false}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-sm font-bold">الذمم</div>
                            <div className="text-xs text-muted-foreground">
                              العملاء والدفاتر
                            </div>
                          </div>
                        </div>
                        {fullscreen && <ModuleSwitch active={activeModule} onSwitch={switchModule} />}
                        <Button
                          className="mb-1"
                          onClick={openNewAccount}
                          title="Ctrl+D"
                        >
                          <Plus className="size-4" /> حساب جديد
                          <Kbd>Ctrl+D</Kbd>
                        </Button>
                        {ACCOUNTS_NAV.map(({ key, label, icon }) =>
                          navItem(key, label, icon),
                        )}
                      </>
                    )}
                    {activeModule === "stock" &&
                      NAV.slice(6, 7).map(({ key, label, icon }) => navItem(key, label, icon))}
                    <div className="mt-auto border-t pt-2" />
                    {NAV.slice(7).map(({ key, label, icon }) =>
                      navItem(key, label, icon),
                    )}
                  </aside>

                  <main className="flex-1 overflow-auto p-6">
                    <div
                      key={page}
                      className="page-enter mx-auto w-full max-w-7xl"
                    >
                      {page === "dashboard" && <DashboardPage key={nonce} />}
                      {page === "items" && (
                        <ItemsPage onMove={openMove} reloadTick={nonce} />
                      )}
                      {page === "movements" && (
                        <MovementsPage key={nonce} adminActive={adminActive} />
                      )}
                      {page === "returns" && <ReturnsPage key={nonce} />}
                      {page === "inventory" && <InventoryPage key={nonce} />}
                      {page === "reports" && <ReportsPage key={nonce} />}
                      {page === "lookups" && <LookupsPage key={nonce} />}
                      {page === "template" && <PrintTemplatePage />}
                      {page === "receiptTemplate" && <ReceiptTemplatePage />}
                      {page === "settings" && <SettingsPage />}
                      {page === "cashCurrent" && (
                        <CashCurrentPage
                          version={cashVersion}
                          onAdd={() => setCashExpenseOpen(true)}
                          onClose={() => setCashCloseOpen(true)}
                          onBalances={() => {
                            setActiveModule("accounts");
                            setPage("accountsCustomers");
                          }}
                        />
                      )}
                      {page === "cashDays" && (
                        <CashDaysPage key={cashVersion} />
                      )}
                      {page === "cashReports" && (
                        <CashReportsPage key={cashVersion} />
                      )}
                      {page === "cashCorrections" && (
                        <CashCorrectionsPage key={cashVersion} />
                      )}
                      {page === "accountsCustomers" && (
                        <BalancesPage key={nonce} />
                      )}
                      {page === "accountsLedger" && (
                        <AccountsLedgerPage key={nonce} />
                      )}
                      {page === "accountsReports" && (
                        <AccountsReportsPage key={nonce} />
                      )}
                    </div>
                  </main>
                </div>
              </div>

              <Dialog open={shortcutsOpen} onOpenChange={setShortcutsOpen}>
                <DialogContent className="max-w-md">
                  <DialogHeader>
                    <DialogTitle>لوحة الاختصارات</DialogTitle>
                    <DialogDescription>اضغط Ctrl+/ في أي وقت لإظهار هذه القائمة أو إخفائها.</DialogDescription>
                  </DialogHeader>
                  <div className="space-y-4 text-sm">
                    {SHORTCUT_GROUPS.map((g) => (
                      <div key={g.title} className="space-y-1.5">
                        <div className="font-semibold text-muted-foreground">{g.title}</div>
                        {g.items.map(([keys, text]) => (
                          <div key={keys} className="flex items-center justify-between gap-4">
                            <span>{text}</span>
                            <kbd dir="ltr" className="rounded border bg-muted px-2 py-0.5 text-xs">
                              {keys}
                            </kbd>
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                </DialogContent>
              </Dialog>

              <MovementDialog
                open={move.open}
                onOpenChange={(open) => setMove((m) => ({ ...m, open }))}
                kind={move.kind}
                itemId={move.itemId}
                onDone={() => setNonce((n) => n + 1)}
              />
              <CashExpenseDialog
                open={cashExpenseOpen}
                onOpenChange={setCashExpenseOpen}
                onDone={() => setCashVersion((v) => v + 1)}
              />
              <CashCloseDialog
                open={cashCloseOpen}
                onOpenChange={setCashCloseOpen}
                onDone={() => setCashVersion((v) => v + 1)}
              />
              <StartupAlert />
              {GUIDE_PROMPT_ENABLED && <GuidePrompt />}
              <AdminMode onStatus={setAdminActive} />
              <Toaster position="top-center" dir="rtl" richColors />
            </AppActionsProvider>
          </TemplateProvider>
        </CashSettingsProvider>
      </SettingsProvider>
    </DirectionProvider>
  );
}

export default function App() {
  useEffect(() => {
    applyTheme(loadTheme());
    return startThemeWatcher();
  }, []);
  const [open, setOpen] = useState(false);
  const [required, setRequired] = useState<boolean | null>(null);
  useEffect(() => {
    void loadAccessFlags()
      .then((f) => setRequired(f.required))
      .catch(() => setRequired(false));
  }, []);
  const [locked, setLocked] = useState<boolean | null>(null);
  useEffect(() => {
    // إن تعذّر التحقق من حالة القفل يُسمح بالدخول، لأن القفل رادع لا يجب أن يعطّل البرنامج بخطأ تقني
    void Status(localRFC3339(new Date()))
      .then(([l]) => setLocked(l))
      .catch(() => setLocked(false));
  }, []);
  if (locked === null || required === null) return null;
  if (locked) return <LockScreen onUnlocked={() => setLocked(false)} />;
  if (required && !open) return <LoginPage onOpen={() => setOpen(true)} />;
  return (
    <>
      <AppShell />
      <ImagePrintShortcut />
    </>
  );
}
