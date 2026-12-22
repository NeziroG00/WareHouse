import { useEffect, useState } from "react";
import { Get, Device } from "../../bindings/warehouse-app/internal/services/infoservice";
import { errMsg } from "@/lib/api";

type AppInfo = NonNullable<Awaited<ReturnType<typeof Get>>>;
type DeviceInfo = NonNullable<Awaited<ReturnType<typeof Device>>>;

/* صف معلومات بنفس أسلوب صفحة معلومات النظام: اسم على اليمين وقيمة على اليسار. */
function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  if (value === "" || value === null || value === undefined) return null;
  return (
    <div className="flex items-baseline justify-between gap-6 border-b py-2.5 text-sm last:border-b-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-start font-medium text-foreground" dir="ltr">
        {value}
      </span>
    </div>
  );
}

function useInfo() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    Get()
      .then(setInfo)
      .catch((e) => setErr(errMsg(e)));
  }, []);
  return { info, err };
}

/* معلومات البرنامج: الشعار والاسم والإصدار، ثم الصفوف. */
export function ProgramPanel() {
  const { info, err } = useInfo();
  if (err) return <p className="text-sm text-red-600">{err}</p>;
  if (!info) return null;
  const credits = info.credits ?? [];
  return (
    <div className="rounded-md border bg-background p-5">
      <div className="mb-4 flex items-center gap-4 border-b pb-4">
        <div className="brand-mark grid size-16 shrink-0 place-items-center rounded-2xl">
          <img src="/warehouse-mark.png" alt="" className="size-12 object-contain" draggable={false} />
        </div>
        <div>
          <p className="text-lg font-bold">{info.name}</p>
          <p className="text-sm text-muted-foreground" dir="ltr">v{info.version}</p>
        </div>
      </div>
      <InfoRow label="المطوّر" value={info.developer} />
      <InfoRow label="الوصف" value={info.description} />
      <InfoRow label="إصدار قاعدة البيانات" value={String(info.dbVersion)} />
      <InfoRow label="أحدث إصدار للقاعدة" value={String(info.latestDbVersion)} />
      <InfoRow label="الترقية المدعومة" value={`${info.upgradeFrom} → ${info.latestDbVersion}`} />
      <InfoRow label="شكر وتقدير" value={credits.join("، ")} />
    </div>
  );
}

/* معلومات الجهاز: كصفحة معلومات النظام في لينكس مينت. */
export function DevicePanel() {
  const [dev, setDev] = useState<DeviceInfo | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    Device()
      .then((d) => setDev(d))
      .catch((e) => setErr(errMsg(e)));
  }, []);
  if (err) return <p className="text-sm text-red-600">{err}</p>;
  if (!dev) return null;
  return (
    <div className="rounded-md border bg-background p-5">
      <InfoRow label="اسم الجهاز" value={dev.hostname} />
      <InfoRow label="النظام" value={dev.os} />
      <InfoRow label="المعمارية" value={dev.arch} />
      <InfoRow label="المعالج" value={dev.cpu} />
      <InfoRow label="عدد الأنوية" value={dev.cores > 0 ? String(dev.cores) : ""} />
      <InfoRow label="الذاكرة" value={dev.ram} />
    </div>
  );
}

/* التواصل: البريد والهاتف وواتساب وتليجرام. الفارغ يُعلَن «غير متوفر» بدل أن يختفي. */
export function ContactPanel() {
  const { info, err } = useInfo();
  if (err) return <p className="text-sm text-red-600">{err}</p>;
  if (!info) return null;
  const phoneDigits = info.phone.replace(/\D/g, "");
  const telegram = info.telegram.replace(/^@/, "");
  const rows: { label: string; value: string; href?: string }[] = [
    { label: "البريد الإلكتروني", value: info.email, href: info.email ? `mailto:${info.email}` : undefined },
    { label: "الهاتف", value: info.phone, href: phoneDigits ? `tel:+${phoneDigits}` : undefined },
    { label: "واتساب", value: info.whatsapp, href: phoneDigits ? `https://wa.me/${phoneDigits}` : undefined },
    { label: "تليجرام", value: telegram ? `@${telegram}` : "", href: telegram ? `https://t.me/${telegram}` : undefined },
  ];
  return (
    <div className="rounded-md border bg-background p-5">
      {rows.map((r) => (
        <div key={r.label} className="flex items-baseline justify-between gap-6 border-b py-2.5 text-sm last:border-b-0">
          <span className="text-muted-foreground">{r.label}</span>
          {r.value === "" ? (
            <span className="text-muted-foreground">غير متوفر</span>
          ) : r.href ? (
            <a href={r.href} target="_blank" rel="noreferrer" className="font-medium text-primary underline-offset-4 hover:underline" dir="ltr">
              {r.value}
            </a>
          ) : (
            <span className="font-medium" dir="ltr">{r.value}</span>
          )}
        </div>
      ))}
    </div>
  );
}
