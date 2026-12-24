import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CorrectClosedGrant, SetCorrectClosedGrant } from "../../bindings/warehouse-app/internal/services/adminservice";
import { errMsg } from "@/lib/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui";

/* إذن المدير: يسمح للمستخدم العادي بتصحيح المصروفات بعد إغلاق جلساتها. يُسحب في أي وقت. */
export function CorrectClosedGrantCard() {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    CorrectClosedGrant()
      .then((v) => setOn(v))
      .catch(() => setOn(false));
  }, []);
  if (on === null) return null;
  const toggle = async (next: boolean) => {
    try {
      await SetCorrectClosedGrant(next);
      setOn(next);
      toast.success(next ? "تم منح إذن تصحيح المصروفات بعد الإغلاق" : "تم سحب الإذن");
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>تصحيح المصروفات بعد الإغلاق</CardTitle>
        <CardDescription>
          افتراضياً لا يُصحَّح مصروف بعد إغلاق جلسته. فعّل الإذن لمنح المستخدم العادي هذه الصلاحية.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <label className="flex items-center justify-between gap-3 text-sm">
          السماح للمستخدم العادي بالتصحيح بعد الإغلاق
          <input type="checkbox" className="size-4" checked={on} onChange={(e) => void toggle(e.target.checked)} />
        </label>
      </CardContent>
    </Card>
  );
}
