import { useRef, useState } from "react";
import { Button, Input } from "@/components/ui";
import { checkOpenPassword } from "@/lib/access";
import { markAdminUnlocked } from "@/components/common";
import { APP_VERSION } from "@/lib/version";

const VERSION_CLICKS = 15;
const VERSION_GAP_MS = 2000;

/** صفحة الدخول عند فتح البرنامج: حقل الكلمة وزر الدخول فقط. */
export function LoginPage({ onOpen }: { onOpen: () => void }) {
  const [pwd, setPwd] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const clicks = useRef({ n: 0, last: 0 });

  const onVersionClick = () => {
    const now = Date.now();
    clicks.current = now - clicks.current.last > VERSION_GAP_MS ? { n: 1, last: now } : { n: clicks.current.n + 1, last: now };
    if (clicks.current.n >= VERSION_CLICKS) {
      clicks.current = { n: 0, last: 0 };
      markAdminUnlocked();
    }
  };

  const submit = async () => {
    setBusy(true);
    setErr("");
    try {
      if (await checkOpenPassword(pwd)) {
        onOpen();
      } else {
        setErr("كلمة الفتح غير صحيحة");
        setPwd("");
      }
    } catch {
      setErr("تعذّر التحقق، أعد المحاولة");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex h-screen flex-col items-center justify-center gap-6 bg-background px-6" dir="rtl">
      <form
        className="flex w-full max-w-xs flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && pwd) void submit();
        }}
      >
        <Input
          type="password"
          autoFocus
          dir="ltr"
          value={pwd}
          maxLength={32}
          onChange={(e) => setPwd(e.target.value)}
          placeholder="••••"
          className="text-center tracking-[0.4em]"
        />
        {err && <p className="text-center text-xs text-red-600">{err}</p>}
        <Button type="submit" disabled={busy || !pwd}>
          دخول
        </Button>
      </form>
      <div className="select-none text-center text-[10px] tracking-wide text-muted-foreground/70" onClick={onVersionClick}>
        WareHouse · {APP_VERSION}
      </div>
    </div>
  );
}
