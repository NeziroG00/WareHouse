import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Activate, ActivateTrial, Status } from "../../bindings/warehouse-app/internal/services/lockservice";
import { errMsg } from "@/lib/api";
import { localRFC3339 } from "@/lib/time";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from "@/components/ui";

type Choice = "none" | "24" | "custom" | "trial";

/* الإعدادات السرية: تُفتح من الوضع الإداري بعد 20 ضغطة إضافية على رقم الإصدار. */
export function SecretSettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [choice, setChoice] = useState<Choice>("none");
  const [custom, setCustom] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    Status(localRFC3339(new Date()))
      .then(([locked, lockAt]) =>
        setStatus(
          lockAt ? (locked ? `القفل مفعّل منذ ${lockAt}` : `القفل مجدول: ${lockAt}`) : "القفل غير مفعّل",
        ),
      )
      .catch((e) => setStatus(errMsg(e)));
  }, [open]);

  const days = choice === "none" ? 0 : choice === "24" ? 24 : Number(custom);
  const isTrial = choice === "trial";

  const save = async () => {
    if (choice === "custom" && (!Number.isInteger(days) || days < 1 || days > 3650)) {
      toast.error("أدخل عدد أيام بين 1 و3650");
      return;
    }
    if (isTrial && (!Number.isInteger(Number(custom)) || Number(custom) < 1 || Number(custom) > 1440)) {
      toast.error("أدخل عدد دقائق بين 1 و1440");
      return;
    }
    setBusy(true);
    try {
      const lockAt = isTrial
        ? await ActivateTrial(Number(custom), localRFC3339(new Date()))
        : await Activate(days, localRFC3339(new Date()));
      toast.success(days === 0 ? "تم إلغاء القفل" : "تم جدولة القفل");
      setStatus(lockAt ? `القفل مجدول: ${lockAt}` : "القفل غير مفعّل");
      onOpenChange(false);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const options: { value: Choice; label: string }[] = [
    { value: "none", label: "بلا قفل" },
    { value: "24", label: "بعد 24 يوماً" },
    { value: "custom", label: "عدد أيام محدد" },
    { value: "trial", label: "تجربة (بعد دقائق)" },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>الإعدادات السرية</DialogTitle>
          <DialogDescription>
            يبدأ القفل عند الساعة 9:30 صباحاً من اليوم الذي يكمل فيه العدد المختار.
          </DialogDescription>
        </DialogHeader>

        <p className="text-sm text-muted-foreground" dir="ltr">
          {status}
        </p>

        <div className="flex flex-col gap-2">
          {options.map((o) => (
            <Button
              key={o.value}
              type="button"
              variant={choice === o.value ? "default" : "outline"}
              onClick={() => setChoice(o.value)}
            >
              {o.label}
            </Button>
          ))}
          {(choice === "custom" || isTrial) && (
            <Input
              dir="ltr"
              inputMode="numeric"
              placeholder={isTrial ? "عدد الدقائق (1 - 1440)" : "عدد الأيام (1 - 3650)"}
              value={custom}
              onChange={(e) => setCustom(e.target.value.replace(/\D/g, ""))}
            />
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            إغلاق
          </Button>
          <Button type="button" onClick={save} disabled={busy}>
            حفظ
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
