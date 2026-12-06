import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, errMsg } from "@/cash/api";
import { useCashSettings } from "@/cash/settings";
import { cn } from "@/lib/utils";

const SHEET_OPTIONS: { value: boolean; title: string; hint: string }[] = [
  {
    value: false,
    title: "الكشف الورقي لا يشمل مصروفات الصندوق",
    hint: "المتوقع في الدرج = مبلغ الكشف − مصروفات الصندوق في الجلسة (الافتراضي).",
  },
  {
    value: true,
    title: "الكشف الورقي يشمل خصم المصروفات أصلاً",
    hint: "المتوقع في الدرج = مبلغ الكشف كما هو.",
  },
];

/** بطاقة إعدادات الصندوق داخل صفحة الإعدادات. تاريخ العرض مشترك مع المخزن ويُضبط من بطاقة «عام». */
export function CashSettingsCard() {
  const { settings, reload } = useCashSettings();
  const [currency, setCurrency] = useState(settings.currencyLabel);
  const [includes, setIncludes] = useState(settings.sheetIncludesExpenses);

  useEffect(() => {
    setCurrency(settings.currencyLabel);
    setIncludes(settings.sheetIncludesExpenses);
  }, [settings.currencyLabel, settings.sheetIncludesExpenses]);

  const save = async () => {
    try {
      await api.settings.save({ currencyLabel: currency, sheetIncludesExpenses: includes });
      await reload();
      toast.success("تم حفظ إعدادات الصندوق");
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>الصندوق</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
          <Label htmlFor="cash-currency">رمز العملة</Label>
          <Input id="cash-currency" className="w-32" value={currency} onChange={(e) => setCurrency(e.target.value)} />
        </div>

        <div className="space-y-2">
          <Label>طريقة حساب المتوقع عند إغلاق الجلسة</Label>
          <div className="space-y-2">
            {SHEET_OPTIONS.map((o) => (
              <button
                key={String(o.value)}
                type="button"
                onClick={() => setIncludes(o.value)}
                className={cn(
                  "block w-full rounded-md border p-3 text-start transition-colors",
                  includes === o.value ? "border-primary bg-accent" : "bg-background hover:bg-accent/50",
                )}
              >
                <div className="text-sm font-semibold">{o.title}</div>
                <div className="text-xs text-muted-foreground">{o.hint}</div>
              </button>
            ))}
          </div>
          <p className="text-sm text-muted-foreground">
            يؤثر على الإغلاقات الجديدة فقط؛ كل إغلاق سابق يحتفظ بالطريقة التي سُجّل بها.
          </p>
        </div>

        <Button onClick={save}>حفظ إعدادات الصندوق</Button>
      </CardContent>
    </Card>
  );
}
