import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, errMsg } from "@/cash/api";
import { useCashSettings } from "@/cash/settings";
import { cn } from "@/lib/utils";
import type { DateMode } from "@/lib/api";
import { ConfirmDialog } from "@/components/ConfirmDialog";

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
	const [minorDigits, setMinorDigits] = useState(String(settings.minorDigits));
	const [dateDisplay, setDateDisplay] = useState<DateMode>(settings.dateDisplay);
	const [timeFormat, setTimeFormat] = useState<"12" | "24">(settings.timeFormat);
	const [includes, setIncludes] = useState(settings.sheetIncludesExpenses);
	const [confirmOpen, setConfirmOpen] = useState(false);

	useEffect(() => {
		setCurrency(settings.currencyLabel);
		setMinorDigits(String(settings.minorDigits));
		setDateDisplay(settings.dateDisplay);
		setTimeFormat(settings.timeFormat);
		setIncludes(settings.sheetIncludesExpenses);
	}, [settings]);

	const save = async () => {
		try {
			await api.settings.save({
				currencyLabel: currency,
				minorDigits: Number(minorDigits) || 0,
				dateDisplay,
				timeFormat,
				sheetIncludesExpenses: includes,
			});
			await reload();
			setConfirmOpen(false);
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
					<Input
						id="cash-currency"
						className="w-32"
						value={currency}
						onChange={(e) => setCurrency(e.target.value)}
					/>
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
									includes === o.value
										? "border-primary bg-accent"
										: "bg-background hover:bg-accent/50",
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

				<div className="grid gap-4 sm:grid-cols-2">
					<div className="space-y-2">
						<Label>تاريخ الصندوق</Label>
						<div className="flex flex-wrap gap-2">
							{([["gregorian", "ميلادي"], ["hijri", "هجري"], ["both", "الاثنان"]] as [DateMode, string][]).map(([value, label]) => (
								<button key={value} type="button" onClick={() => setDateDisplay(value)} className={cn("rounded-md border px-3 py-2 text-sm", dateDisplay === value ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent")}>{label}</button>
							))}
						</div>
					</div>
					<div className="space-y-2">
						<Label>ساعة الصندوق</Label>
						<div className="flex gap-2">
							<button type="button" onClick={() => setTimeFormat("12")} className={cn("rounded-md border px-3 py-2 text-sm", timeFormat === "12" ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent")}>12 ساعة</button>
							<button type="button" onClick={() => setTimeFormat("24")} className={cn("rounded-md border px-3 py-2 text-sm", timeFormat === "24" ? "border-primary bg-primary text-primary-foreground" : "bg-background hover:bg-accent")}>24 ساعة</button>
						</div>
					</div>
				</div>

				<div className="space-y-2">
					<Label htmlFor="cash-minor-digits">خانات الكسور بعد الرقم</Label>
					<Input id="cash-minor-digits" dir="ltr" inputMode="numeric" className="w-28 text-start" value={minorDigits} onChange={(e) => setMinorDigits(e.target.value.replace(/\D/g, "").slice(0, 1))} />
					<p className="text-xs text-muted-foreground">تُعرض الكسور فقط إذا كان المبلغ يحتوي كسراً فعلياً.</p>
				</div>

				<Button onClick={() => setConfirmOpen(true)}>حفظ إعدادات الصندوق</Button>

				<ConfirmDialog
					open={confirmOpen}
					onOpenChange={setConfirmOpen}
					onConfirm={() => { void save(); }}
					title="تأكيد حفظ الإعدادات"
					description="هل أنت متأكد أنك تريد حفظ إعدادات الصندوق؟"
				/>
			</CardContent>
		</Card>
	);
}
