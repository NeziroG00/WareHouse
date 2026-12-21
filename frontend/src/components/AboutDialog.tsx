import { useEffect, useState } from "react";
import { Get } from "../../bindings/warehouse-app/internal/services/infoservice";
import { errMsg } from "@/lib/api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui";

type Info = Awaited<ReturnType<typeof Get>>;

/* صفحة معلومات البرنامج والمطوّر: تُقرأ من الخادم، فالإصدار هو نفسه الذي بُني به البرنامج. */
export function AboutDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [info, setInfo] = useState<Info>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!open) return;
    setErr("");
    Get()
      .then(setInfo)
      .catch((e) => setErr(errMsg(e)));
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>معلومات البرنامج</DialogTitle>
          <DialogDescription>تفاصيل الإصدار وقاعدة البيانات والمطوّر</DialogDescription>
        </DialogHeader>

        {err && <p className="text-sm text-red-600">{err}</p>}

        {info && (
          <div className="flex flex-col items-center gap-4 text-sm">
            <img src="/warehouse-mark.png" alt="" className="h-20 w-20 object-contain" />
            <div className="text-center">
              <p className="text-lg font-semibold">{info.name}</p>
              <p dir="ltr" className="text-muted-foreground">
                الإصدار {info.version}
              </p>
            </div>

            <dl className="grid w-full grid-cols-2 gap-x-4 gap-y-2">
              <dt className="text-muted-foreground">المطوّر</dt>
              <dd>{info.developer}</dd>
              <dt className="text-muted-foreground">إصدار قاعدة البيانات</dt>
              <dd dir="ltr" className="text-start">
                {info.dbVersion}
              </dd>
              <dt className="text-muted-foreground">أحدث إصدار للقاعدة</dt>
              <dd dir="ltr" className="text-start">
                {info.latestDbVersion}
              </dd>
              <dt className="text-muted-foreground">الترقية المدعومة</dt>
              <dd>
                من الإصدار {info.upgradeFrom} إلى {info.latestDbVersion}
              </dd>
            </dl>

            {info.credits.length > 0 && (
              <div className="w-full">
                <p className="mb-1 text-muted-foreground">شكر وتقدير</p>
                <ul className="list-inside list-disc">
                  {info.credits.map((c) => (
                    <li key={c}>{c}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
