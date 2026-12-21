import { useEffect, useState } from "react";
import { Get } from "../../bindings/warehouse-app/internal/services/infoservice";
import { errMsg } from "@/lib/api";

type Info = Awaited<ReturnType<typeof Get>>;

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b py-2 last:border-b-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-start font-medium" dir="ltr">
        {value}
      </span>
    </div>
  );
}

/* قسم معلومات البرنامج داخل الإعدادات: الشعار بلون الفرع الحالي، والإصدار، والمطوّر، وحالة القاعدة. */
export function AboutSection() {
  const [info, setInfo] = useState<Info>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    Get()
      .then(setInfo)
      .catch((e) => setErr(errMsg(e)));
  }, []);

  if (err) return <p className="text-center text-sm text-red-600">{err}</p>;
  if (!info) return null;

  const credits = info.credits ?? [];

  return (
    <section className="mx-auto w-full max-w-md rounded-2xl border bg-card p-6 shadow-sm">
      <div className="flex flex-col items-center gap-3">
        <div className="brand-mark grid size-20 place-items-center overflow-hidden rounded-2xl">
          <img src="/warehouse-mark.png" alt="" className="size-16 object-contain" draggable={false} />
        </div>
        <div className="text-center">
          <h2 className="text-lg font-bold">{info.name}</h2>
          <p className="text-sm text-muted-foreground" dir="ltr">
            v{info.version}
          </p>
        </div>
      </div>

      <div className="mt-5 text-sm">
        <Row label="المطوّر" value={info.developer} />
        <Row label="إصدار قاعدة البيانات" value={info.dbVersion} />
        <Row label="أحدث إصدار للقاعدة" value={info.latestDbVersion} />
        <Row label="الترقية المدعومة" value={`${info.upgradeFrom} → ${info.latestDbVersion}`} />
      </div>

      {credits.length > 0 && (
        <div className="mt-5">
          <p className="mb-2 text-sm text-muted-foreground">شكر وتقدير</p>
          <ul className="list-inside list-disc text-sm">
            {credits.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
