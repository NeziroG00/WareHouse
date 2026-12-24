import { Get as getAppInfo } from "../../bindings/warehouse-app/internal/services/infoservice";
import { loadPermissions, savePermissions, type Permissions } from "@/lib/prefs";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
} from "@/components/ui";
import { api, errMsg, type BackupStatus, type DateMode } from "@/lib/api";
import { cn, formatDate } from "@/lib/shared";
import { useSettings } from "@/lib/context";
import { DateText, PageHeader } from "@/components/common";
import { CashSettingsCard } from "@/cash/ui";
import { SecretSettingsDialog } from "@/components/SecretSettingsDialog";
import { CorrectClosedGrantCard } from "@/components/CorrectClosedGrantCard";
import { ProgramPanel, DevicePanel, ContactPanel } from "@/components/AboutPanels";
import { cn as cnTabs } from "@/lib/shared";
import { loadSchedule, loadTheme, saveSchedule, saveTheme, type ThemeMode, type ThemeSchedule } from "@/lib/theme";
import { loadAccessFlags, saveAccessFlags, setOpenPassword, type AccessFlags } from "@/lib/access";

const MODES: { value: DateMode; label: string }[] = [
  { value: "gregorian", label: "ميلادي" },
  { value: "hijri", label: "هجري" },
  { value: "both", label: "الاثنان معاً" },
];

function GeneralCard() {
  const { settings, reload } = useSettings();
  const [mode, setMode] = useState<DateMode>(settings.dateDisplay);
  const [timeFormat, setTimeFormat] = useState<"12" | "24">(
    settings.timeFormat,
  );
  const [warn, setWarn] = useState(String(settings.defaultWarnPercent));
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    setMode(settings.dateDisplay);
    setTimeFormat(settings.timeFormat);
    setWarn(String(settings.defaultWarnPercent));
  }, [settings]);

  const save = async () => {
    try {
      await api.settings.save({
        dateDisplay: mode,
        timeFormat,
        defaultWarnPercent: Number(warn) || 0,
      });
      await reload();
      toast.success("تم حفظ الإعدادات");
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>عام</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label>عرض التاريخ</Label>
          <div className="flex gap-2">
            {MODES.map((m) => (
              <button
                key={m.value}
                type="button"
                onClick={() => setMode(m.value)}
                className={cn(
                  "rounded-md border px-4 py-2 text-sm transition-colors",
                  mode === m.value
                    ? "border-primary bg-primary text-primary-foreground"
                    : "bg-background hover:bg-accent",
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            معاينة:{" "}
            <span dir="ltr">{formatDate(new Date().toISOString(), mode)}</span>
          </p>
        </div>

        <div className="space-y-2">
          <Label>تنسيق الوقت</Label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTimeFormat("12")}
              className={cn(
                "rounded-md border px-4 py-2 text-sm transition-colors",
                timeFormat === "12"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background hover:bg-accent",
              )}
            >
              12 ساعة
            </button>
            <button
              type="button"
              onClick={() => setTimeFormat("24")}
              className={cn(
                "rounded-md border px-4 py-2 text-sm transition-colors",
                timeFormat === "24"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background hover:bg-accent",
              )}
            >
              24 ساعة
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <Label>نسبة التحذير الافتراضية للأصناف الجديدة (%)</Label>
          <Input
            dir="ltr"
            inputMode="numeric"
            className="tabular w-28 text-start"
            value={warn}
            onChange={(e) => setWarn(e.target.value.replace(/\D/g, ""))}
          />
        </div>

        <Button onClick={() => setConfirmOpen(true)}>حفظ الإعدادات</Button>
      </CardContent>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader className="sm:text-start">
            <DialogTitle>تأكيد حفظ الإعدادات</DialogTitle>
            <DialogDescription>
              هل أنت متأكد أنك تريد حفظ هذه الإعدادات؟ سيؤدي ذلك إلى تطبيق
              التغييرات التي أجريتها.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button
              onClick={() => {
                save();
                setConfirmOpen(false);
              }}
            >
              نعم، حفظ الإعدادات
            </Button>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              إلغاء
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function BackupCard() {
  const [st, setSt] = useState<BackupStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const load = () =>
    api.backup
      .status()
      .then(setSt)
      .catch((e) => toast.error(errMsg(e)));

  useEffect(() => {
    void load();
  }, []);

  const pickSecondary = async () => {
    setBusy(true);
    try {
      const dir = await api.backup.pickSecondary();
      if (dir) {
        await api.backup.setSecondary(dir);
        toast.success("تم ضبط مسار النسخ الثانوي");
        await load();
      }
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const clearSecondary = async () => {
    setBusy(true);
    try {
      await api.backup.setSecondary("");
      toast.success("تم إلغاء مسار النسخ الثانوي");
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const doExport = async () => {
    setBusy(true);
    try {
      const path = await api.backup.export();
      if (path) toast.success(`تم تصدير النسخة الاحتياطية إلى: ${path}`);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const doRestore = async () => {
    setConfirm(false);
    setBusy(true);
    try {
      const path = await api.backup.restore();
      if (path) {
        toast.success("تمت الاستعادة بنجاح، سيُعاد تحميل البرنامج");
        setTimeout(() => window.location.reload(), 1200);
      }
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>النسخ الاحتياطي</CardTitle>
        <CardDescription>
          تُنشأ نسخة تلقائية مرة كل يوم عند فتح البرنامج، ويُحتفظ بآخر 30 نسخة.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {st && (
          <div className="space-y-1 text-sm">
            <div>
              <span className="text-muted-foreground">
                مجلد النسخ التلقائية:{" "}
              </span>
              <span dir="ltr" className="select-text break-all">
                {st.dir}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">آخر نسخة: </span>
              {st.lastBackupAt ? (
                <DateText iso={st.lastBackupAt} />
              ) : (
                "لا توجد بعد"
              )}
            </div>
            <div>
              <span className="text-muted-foreground">
                عدد النسخ المحفوظة:{" "}
              </span>
              <span className="tabular">{st.files.length}</span>
            </div>
          </div>
        )}
        <div className="space-y-3 rounded-lg border p-3">
          <div className="space-y-0.5">
            <div className="text-sm font-semibold">مسار نسخ تلقائي ثانوي</div>
            <div className="text-xs text-muted-foreground">
              تُنسخ إليه نسخة كل يوم تلقائياً بجانب النسخة الأساسية، لتبقى لديك
              نسخة إذا تعطّل الجهاز.
            </div>
          </div>
          <div className="rounded-md border border-amber-300 bg-amber-50 p-2.5 text-xs leading-relaxed text-amber-900">
            <strong>تنبيه:</strong> يُفضّل بشدة أن يكون هذا المسار مرتبطاً
            بتخزين خارجي، مثل فلاشة USB أو قرص خارجي، أو مجلد تزامن سحابي
            (Google Drive أو OneDrive أو Dropbox). المجلد الموجود على نفس الجهاز
            لا يحمي من تلف الجهاز نفسه.
          </div>
          {st?.secondaryDir ? (
            <div className="space-y-2 text-sm">
              <div>
                <span className="text-muted-foreground">المسار الحالي: </span>
                <span dir="ltr" className="select-text break-all">
                  {st.secondaryDir}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground">
                  النسخ في المسار الثانوي:{" "}
                </span>
                <span className="tabular">{st.secondaryCount}</span>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={pickSecondary}
                  disabled={busy}
                >
                  تغيير المجلد…
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearSecondary}
                  disabled={busy}
                >
                  إلغاء المسار الثانوي
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="text-sm text-muted-foreground">
                لم يُضبط مسار ثانوي بعد.
              </div>
              <Button size="sm" onClick={pickSecondary} disabled={busy}>
                اختيار مجلد التخزين الخارجي…
              </Button>
            </div>
          )}
        </div>

        <div className="flex gap-2">
          <Button onClick={doExport} disabled={busy}>
            تصدير نسخة احتياطية…
          </Button>
          <Button
            variant="outline"
            onClick={() => setConfirm(true)}
            disabled={busy}
          >
            استعادة نسخة سابقة…
          </Button>
        </div>
      </CardContent>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="max-w-md">
          <DialogHeader className="sm:text-start">
            <DialogTitle>استعادة نسخة سابقة</DialogTitle>
            <DialogDescription>
              سيُستبدل كل ما في البرنامج الآن بمحتوى النسخة التي تختارها. يُحفظ
              نسخة أمان من وضعك الحالي في مجلد النسخ قبل الاستبدال.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button onClick={doRestore}>متابعة واختيار الملف</Button>
            <Button variant="outline" onClick={() => setConfirm(false)}>
              إلغاء
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

// الوضع الإداري: 15 ضغطة متتالية على رقم الإصدار (كل ضغطة خلال ثانيتين من السابقة) تفتح نافذة الرقم السري.
/** تغيير كلمة فتح البرنامج: يظهر للوضع الإداري فقط. */
function OpenPasswordCard() {
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (next !== again) return toast.error("كلمتا الفتح الجديدتان غير متطابقتين");
    setBusy(true);
    try {
      await setOpenPassword(cur, next);
      toast.success("تم تغيير كلمة فتح البرنامج");
      setCur("");
      setNext("");
      setAgain("");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>كلمة فتح البرنامج</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <Input type="password" dir="ltr" placeholder="الكلمة الحالية" value={cur} maxLength={32} onChange={(e) => setCur(e.target.value)} />
        <Input type="password" dir="ltr" placeholder="الكلمة الجديدة" value={next} maxLength={32} onChange={(e) => setNext(e.target.value)} />
        <Input type="password" dir="ltr" placeholder="تأكيد الجديدة" value={again} maxLength={32} onChange={(e) => setAgain(e.target.value)} />
        <Button onClick={save} disabled={busy || !cur || !next || !again}>
          تغيير كلمة الفتح
        </Button>
      </CardContent>
    </Card>
  );
}

/** إعدادات الدخول: طلب كلمة الفتح، والوضع الصامت. تظهر للوضع الإداري فقط. */
function AccessSettingsCard() {
  const [f, setF] = useState<AccessFlags | null>(null);
  useEffect(() => {
    void loadAccessFlags().then(setF).catch(() => undefined);
  }, []);
  if (!f) return null;
  const update = async (patch: Partial<AccessFlags>) => {
    setF({ ...f, ...patch });
    await saveAccessFlags(patch);
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>الدخول</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <label className="flex items-center justify-between gap-3 text-sm">
          طلب كلمة الفتح عند تشغيل البرنامج
          <input type="checkbox" className="size-4" checked={f.required} onChange={(e) => void update({ required: e.target.checked })} />
        </label>
        <label className="flex items-center justify-between gap-3 text-sm">
          الوضع الصامت للوضع الإداري
          <input type="checkbox" className="size-4" checked={f.silent} onChange={(e) => void update({ silent: e.target.checked })} />
        </label>
      </CardContent>
    </Card>
  );
}

/** صلاحيات المستخدم العادي: تظهر للوضع الإداري فقط. */
function PermissionsCard() {
  const [p, setP] = useState<Permissions | null>(null);
  useEffect(() => {
    void loadPermissions().then(setP).catch(() => undefined);
  }, []);
  if (!p) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>صلاحيات المستخدم</CardTitle>
      </CardHeader>
      <CardContent>
        <label className="flex items-center justify-between gap-3 text-sm">
          تعديل قوالب الطباعة
          <input
            type="checkbox"
            className="size-4"
            checked={p.templates}
            onChange={async (e) => {
              const next = { ...p, templates: e.target.checked };
              setP(next);
              await savePermissions(next);
            }}
          />
        </label>
      </CardContent>
    </Card>
  );
}

const ADMIN_CLICKS = 15;
const ADMIN_GAP_MS = 2000;
const SECRET_CLICKS = 20;

type SettingsTab = "general" | "appearance" | "backup" | "security" | "program" | "device" | "contact";

export default function SettingsPage() {
  const clicks = useRef({ n: 0, last: 0 });
  const secretClicks = useRef({ n: 0, last: 0 });
  const [secretOpen, setSecretOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(loadTheme);
  const [schedule, setSchedule] = useState<ThemeSchedule>(loadSchedule);
  const [tab, setTab] = useState<SettingsTab>("general");
  const [version, setVersion] = useState("");
  useEffect(() => {
    void getAppInfo().then((i) => setVersion(i?.version ?? "")).catch(() => setVersion(""));
  }, []);
  const [adminOn, setAdminOn] = useState(false);
  useEffect(() => {
    const sync = () => {
      api.admin.status().then(setAdminOn).catch(() => setAdminOn(false));
    };
    sync();
    window.addEventListener("admin:state", sync);
    return () => window.removeEventListener("admin:state", sync);
  }, []);
  const onVersionClick = () => {
    const now = Date.now();
    if (adminOn) {
      // داخل الوضع الإداري: 20 ضغطة إضافية تفتح الإعدادات السرية، ولا تعيد طلب كلمة الوضع الإداري
      secretClicks.current =
        now - secretClicks.current.last > ADMIN_GAP_MS
          ? { n: 1, last: now }
          : { n: secretClicks.current.n + 1, last: now };
      if (secretClicks.current.n >= SECRET_CLICKS) {
        secretClicks.current = { n: 0, last: 0 };
        setSecretOpen(true);
      }
      return;
    }
    clicks.current = now - clicks.current.last > ADMIN_GAP_MS ? { n: 1, last: now } : { n: clicks.current.n + 1, last: now };
    if (clicks.current.n >= ADMIN_CLICKS) {
      clicks.current = { n: 0, last: 0 };
      // الضغط الكامل يفتح القفل لهذا التشغيل فقط، والنافذة تُفتح بالاختصار Ctrl+Alt+A
      window.dispatchEvent(new Event("admin:unlock"));
    }
  };

  const tabs: { key: SettingsTab; label: string }[] = [
    { key: "general", label: "عام" },
    { key: "appearance", label: "المظهر" },
    { key: "backup", label: "النسخ الاحتياطي" },
    ...(adminOn ? [{ key: "security" as SettingsTab, label: "الأمان" }] : []),
    { key: "program", label: "البرنامج" },
    { key: "device", label: "الجهاز" },
    { key: "contact", label: "التواصل" },
  ];
  return (
    <div>
      <PageHeader title="الإعدادات" />
      <div className="max-w-2xl space-y-5">
        <div className="inline-flex flex-wrap gap-1 rounded-md border bg-background p-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={cnTabs(
                "rounded-md px-3.5 py-1.5 text-sm transition-colors",
                tab === t.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>

        {tab === "general" && (
          <>
            <GeneralCard />
            <CashSettingsCard />
          </>
        )}
        {tab === "appearance" && (
          <Card>
            <CardHeader>
              <CardTitle>المظهر</CardTitle>
              <CardDescription>اختر الوضع الذي يناسب ساعات العمل</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              {(["light", "dark", "system", "schedule"] as ThemeMode[]).map((m) => (
                <Button
                  key={m}
                  type="button"
                  variant={theme === m ? "default" : "outline"}
                  onClick={() => {
                    saveTheme(m);
                    setTheme(m);
                  }}
                >
                  {m === "light" ? "فاتح" : m === "dark" ? "داكن" : m === "system" ? "حسب النظام" : "حسب الوقت"}
                </Button>
              ))}
            </div>
            {theme === "schedule" && (
              <div className="flex flex-wrap items-end gap-4 rounded-md border bg-muted/40 p-3 text-sm">
                <label className="grid gap-1">
                  <span className="text-muted-foreground">يبدأ الداكن</span>
                  <input
                    type="time"
                    dir="ltr"
                    value={schedule.from}
                    onChange={(e) => {
                      if (!e.target.value) return;
                      const next = { ...schedule, from: e.target.value };
                      setSchedule(next);
                      saveSchedule(next);
                      saveTheme("schedule");
                    }}
                    className="h-9 rounded-md border bg-background px-2"
                  />
                </label>
                <label className="grid gap-1">
                  <span className="text-muted-foreground">ينتهي الداكن</span>
                  <input
                    type="time"
                    dir="ltr"
                    value={schedule.to}
                    onChange={(e) => {
                      if (!e.target.value) return;
                      const next = { ...schedule, to: e.target.value };
                      setSchedule(next);
                      saveSchedule(next);
                      saveTheme("schedule");
                    }}
                    className="h-9 rounded-md border bg-background px-2"
                  />
                </label>
                <p className="text-xs text-muted-foreground">يتبدل الوضع تلقائياً عند الوقت المحدد، ويمكن أن تعبر الفترة منتصف الليل.</p>
              </div>
            )}
            </CardContent>
          </Card>
        )}
        {tab === "backup" && <BackupCard />}
        {tab === "security" && adminOn && (
          <>
            <PermissionsCard />
            <OpenPasswordCard />
            <AccessSettingsCard />
            <CorrectClosedGrantCard />
          </>
        )}
        {tab === "program" && <ProgramPanel />}
        {tab === "device" && <DevicePanel />}
        {tab === "contact" && <ContactPanel />}

        <p
          className="cursor-default select-none pt-2 text-center text-xs text-muted-foreground"
          onClick={onVersionClick}
        >
          الإصدار {version}
        </p>
        <SecretSettingsDialog open={secretOpen} onOpenChange={setSecretOpen} />
      </div>
    </div>
  );
}
