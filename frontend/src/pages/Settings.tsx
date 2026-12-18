import { APP_VERSION } from "@/lib/version";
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
import { api, errMsg, type BackupStatus, type DateMode, type SectionsConfig, type StockLine } from "@/lib/api";
import { cn, formatDate } from "@/lib/shared";
import { useSettings } from "@/lib/context";
import { DateText, PageHeader } from "@/components/common";
import { CashSettingsCard } from "@/cash/ui";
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
/** الأقسام والترجيع: طريقة كل قسم، ووقت الترحيل، والمتبقي عند كل قسم، والأصناف القابلة للترجيع. */
function SectionsCard() {
  const [cfg, setCfg] = useState<SectionsConfig | null>(null);
  const [time, setTime] = useState("23:30");
  const [deptId, setDeptId] = useState<number | null>(null);
  const [lines, setLines] = useState<StockLine[]>([]);
  const reload = () =>
    api.sections
      .config()
      .then((c) => {
        setCfg(c);
        setTime(c.postTime);
      })
      .catch((e) => toast.error(errMsg(e)));
  useEffect(() => {
    void reload();
  }, []);
  if (!cfg) return null;
  const showStock = async (id: number) => {
    setDeptId(id);
    setLines(await api.sections.stock(id));
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>الأقسام والترجيع</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          {cfg.departments.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>{d.name}</span>
              <div className="flex items-center gap-2">
                <select
                  className="h-8 rounded-md border bg-background px-2"
                  value={d.mode}
                  onChange={async (e) => {
                    try {
                      await api.sections.setMode(d.id, e.target.value);
                      await reload();
                    } catch (er) {
                      toast.error(errMsg(er));
                    }
                  }}
                >
                  <option value="none">استهلاك مباشر</option>
                  <option value="return">يسمح بالترجيع</option>
                  <option value="auto">ترحيل تلقائي</option>
                </select>
                <button type="button" className="text-xs underline" onClick={() => void showStock(d.id)}>
                  المتبقي
                </button>
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2 text-sm">
          وقت الترحيل التلقائي
          <input dir="ltr" className="h-8 w-24 rounded-md border bg-background px-2" value={time} onChange={(e) => setTime(e.target.value)} />
          <button
            type="button"
            className="text-xs underline"
            onClick={async () => {
              try {
                await api.sections.setPostTime(time);
                toast.success("تم حفظ وقت الترحيل");
                await reload();
              } catch (er) {
                toast.error(errMsg(er));
              }
            }}
          >
            حفظ
          </button>
        </div>
        {deptId !== null && (
          <div className="space-y-2 border-t pt-3 text-sm">
            <div className="font-semibold">المتبقي عند القسم</div>
            {lines.length === 0 && <div className="text-muted-foreground">لا يوجد متبقٍّ</div>}
            {lines.map((l) => (
              <div key={l.itemId} className="flex items-center justify-between gap-2">
                <span>
                  {l.name}: {l.qty} {l.baseUnit}
                </span>
                <button
                  type="button"
                  className="text-xs underline"
                  onClick={async () => {
                    const v = window.prompt(`كمية الترجيع بـ ${l.baseUnit}`, String(l.qty));
                    if (!v) return;
                    try {
                      await api.sections.ret(deptId, l.itemId, Number(v), "");
                      toast.success("تم الترجيع");
                      setLines(await api.sections.stock(deptId));
                    } catch (er) {
                      toast.error(errMsg(er));
                    }
                  }}
                >
                  ترجيع
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="space-y-1 border-t pt-3 text-sm">
          <div className="font-semibold">الأصناف القابلة للترجيع</div>
          {cfg.items.map((it) => (
            <label key={it.id} className="flex items-center justify-between gap-2">
              <span>{it.name}</span>
              <input
                type="checkbox"
                className="size-4"
                checked={it.returnable}
                onChange={async (e) => {
                  try {
                    await api.sections.setReturnable(it.id, e.target.checked);
                    await reload();
                  } catch (er) {
                    toast.error(errMsg(er));
                  }
                }}
              />
            </label>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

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

export default function SettingsPage() {
  const clicks = useRef({ n: 0, last: 0 });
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
    clicks.current = now - clicks.current.last > ADMIN_GAP_MS ? { n: 1, last: now } : { n: clicks.current.n + 1, last: now };
    if (clicks.current.n >= ADMIN_CLICKS) {
      clicks.current = { n: 0, last: 0 };
      // الضغط الكامل يفتح القفل لهذا التشغيل فقط، والنافذة تُفتح بالاختصار Ctrl+Alt+A
      window.dispatchEvent(new Event("admin:unlock"));
    }
  };

  return (
    <div>
      <PageHeader title="الإعدادات" />
      <div className="max-w-2xl space-y-5">
        <GeneralCard />
        <CashSettingsCard />
        <BackupCard />
        <SectionsCard />
        {adminOn && <PermissionsCard />}
        {adminOn && <OpenPasswordCard />}
        {adminOn && <AccessSettingsCard />}
        <p
          className="cursor-default select-none pt-2 text-center text-xs text-muted-foreground"
          onClick={onVersionClick}
        >
          الإصدار {APP_VERSION}
        </p>
      </div>
    </div>
  );
}
