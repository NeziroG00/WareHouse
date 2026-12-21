import { useEffect, useState } from "react";
import { Get } from "../../bindings/warehouse-app/internal/services/infoservice";
import { errMsg } from "@/lib/api";

type Info = Awaited<ReturnType<typeof Get>>;

/* معلومات البرنامج كشريط واحد بنفس أسلوب شريط تبويبات الترجيع: حاوية بحد خفيف وخلفية الثيم، بلا بطاقات وبلا أيقونات. */
export function AboutSection() {
  const [info, setInfo] = useState<Info>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    Get()
      .then(setInfo)
      .catch((e) => setErr(errMsg(e)));
  }, []);

  if (err) return <p className="text-sm text-red-600">{err}</p>;
  if (!info) return null;

  const credits = info.credits ?? [];

  return (
    <div className="rounded-lg border bg-background p-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <span className="font-bold">{info.name}</span>
        <span className="text-muted-foreground" dir="ltr">
          v{info.version}
        </span>
        <span className="text-muted-foreground">
          المطوّر: <span className="text-foreground">{info.developer}</span>
        </span>
        <span className="text-muted-foreground">
          القاعدة:{" "}
          <span className="tabular-nums text-foreground" dir="ltr">
            {info.dbVersion} / {info.latestDbVersion}
          </span>
        </span>
        <span className="text-muted-foreground">
          الترقية:{" "}
          <span className="tabular-nums text-foreground" dir="ltr">
            {info.upgradeFrom} → {info.latestDbVersion}
          </span>
        </span>
      </div>
      <p className="mt-2 text-muted-foreground">{info.description}</p>
      {credits.length > 0 && (
        <p className="mt-2 text-muted-foreground">
          شكر وتقدير: <span className="text-foreground">{credits.join("، ")}</span>
        </p>
      )}
    </div>
  );
}
