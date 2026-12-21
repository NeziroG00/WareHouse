import { useState } from "react";
import { Unlock } from "../../bindings/warehouse-app/internal/services/lockservice";
import { errMsg } from "@/lib/api";
import { localRFC3339 } from "@/lib/time";
import { APP_VERSION } from "@/lib/version";
import { Button, Input } from "@/components/ui";

/* شاشة القفل المؤجّل: تمنع استخدام البرنامج وكل قواعد البيانات حتى إدخال كلمة الفتح الصحيحة. */
export function LockScreen({ onUnlocked }: { onUnlocked: () => void }) {
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setErr("");
    try {
      const ok = await Unlock(text, localRFC3339(new Date()));
      if (ok) {
        onUnlocked();
      } else {
        setErr("كلمة الفتح غير صحيحة");
        setText("");
      }
    } catch (e) {
      setErr(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-screen flex-col items-center justify-center gap-6 bg-background px-6" dir="rtl">
      <div className="max-w-sm text-center">
        <h1 className="text-lg font-semibold">تم قفل البرنامج وكل قواعد البيانات</h1>
        <p className="mt-2 text-sm text-muted-foreground">أدخل كلمة الفتح لتتمكن من استخدام البرنامج</p>
      </div>
      <form
        className="flex w-full max-w-xs flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && text) void submit();
        }}
      >
        <Input
          type="password"
          autoFocus
          dir="ltr"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="text-center"
        />
        {err && <p className="text-center text-xs text-red-600">{err}</p>}
        <Button type="submit" disabled={busy || !text}>
          فتح
        </Button>
      </form>
      <div className="select-none text-center text-[10px] tracking-wide text-muted-foreground/70">
        WareHouse · {APP_VERSION}
      </div>
    </div>
  );
}
