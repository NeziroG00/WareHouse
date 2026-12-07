import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, errMsg, type BackupStatus, type DateMode } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import { useSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";
import { DateText, PageHeader } from "@/components/common";
import { CashSettingsCard } from "@/cash/components/CashSettingsCard";

const MODES: { value: DateMode; label: string }[] = [
  { value: "gregorian", label: "ميلادي" },
  { value: "hijri", label: "هجري" },
  { value: "both", label: "الاثنان معاً" },
];

function GeneralCard() {
  const { settings, reload } = useSettings();
  const [mode, setMode] = useState<DateMode>(settings.dateDisplay);
  const [timeFormat, setTimeFormat] = useState<"12" | "24">(settings.timeFormat);
  const [warn, setWarn] = useState(String(settings.defaultWarnPercent));
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    setMode(settings.dateDisplay);
    setTimeFormat(settings.timeFormat);
    setWarn(String(settings.defaultWarnPercent));
  }, [settings]);

  const save = async () => {
    try {
      await api.settings.save({ dateDisplay: mode, timeFormat, defaultWarnPercent: Number(warn) || 0 });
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
            معاينة: <span dir="ltr">{formatDate(new Date().toISOString(), mode)}</span>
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
              هل أنت متأكد أنك تريد حفظ هذه الإعدادات؟ سيؤدي ذلك إلى تطبيق التغييرات التي أجريتها.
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
        <CardDescription>تُنشأ نسخة تلقائية مرة كل يوم عند فتح البرنامج، ويُحتفظ بآخر 30 نسخة.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {st && (
          <div className="space-y-1 text-sm">
            <div>
              <span className="text-muted-foreground">مجلد النسخ التلقائية: </span>
              <span dir="ltr" className="select-text break-all">
                {st.dir}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">آخر نسخة: </span>
              {st.lastBackupAt ? <DateText iso={st.lastBackupAt} /> : "لا توجد بعد"}
            </div>
            <div>
              <span className="text-muted-foreground">عدد النسخ المحفوظة: </span>
              <span className="tabular">{st.files.length}</span>
            </div>
          </div>
        )}
        <div className="flex gap-2">
          <Button onClick={doExport} disabled={busy}>
            تصدير نسخة احتياطية…
          </Button>
          <Button variant="outline" onClick={() => setConfirm(true)} disabled={busy}>
            استعادة نسخة سابقة…
          </Button>
        </div>
      </CardContent>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="max-w-md">
          <DialogHeader className="sm:text-start">
            <DialogTitle>استعادة نسخة سابقة</DialogTitle>
            <DialogDescription>
              سيُستبدل كل ما في البرنامج الآن بمحتوى النسخة التي تختارها. يُحفظ نسخة أمان من وضعك الحالي في مجلد النسخ
              قبل الاستبدال.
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

export default function SettingsPage() {
  return (
    <div>
      <PageHeader title="الإعدادات" />
      <div className="max-w-2xl space-y-5">
        <GeneralCard />
        <CashSettingsCard />
        <BackupCard />
      </div>
    </div>
  );
}
