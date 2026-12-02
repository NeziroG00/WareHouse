import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

export function AdminMode({ onStatus }: { onStatus: (active: boolean) => void }) {
  const buffer = useRef("");
  const lastKey = useRef(0);
  const [active, setActive] = useState(false);

  useEffect(() => {
    void api.admin.status().then((v) => { setActive(v); onStatus(v); });
  }, [onStatus]);

  useEffect(() => {
    const ctrlAlt = (e: KeyboardEvent) => e.ctrlKey && e.altKey;
    const onKey = async (e: KeyboardEvent) => {
      if (ctrlAlt(e)) {
        e.preventDefault();
        if (e.repeat) return;
        if (active) {
          await api.admin.exit();
          setActive(false); onStatus(false);
        } else {
          buffer.current = "";
          lastKey.current = Date.now();
        }
        return;
      }
      if (!active && /^\d$/.test(e.key)) {
        const now = Date.now();
        if (now - lastKey.current > 5000) buffer.current = "";
        buffer.current += e.key;
        lastKey.current = now;
        if (buffer.current.length === 9) {
          const entered = buffer.current;
          buffer.current = "";
          try {
            const ok = await api.admin.enter(entered);
            setActive(ok); onStatus(ok);
          } catch { /* لا يظهر أي أثر للخطأ */ }
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, onStatus]);

  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(async () => {
      const v = await api.admin.status();
      if (!v) { setActive(false); onStatus(false); }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [active, onStatus]);

  if (!active) return null;
  return <span className="fixed top-2 left-2 z-50 size-3 rounded-full bg-red-600 shadow" title="الوضع الإداري" />;
}
