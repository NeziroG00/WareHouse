import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button, Input, Panel, PanelFooter, PanelHeader, PanelStat } from "@/components/ui";
import { api, errMsg, type Movement, type Named } from "@/lib/api";
import { movementsSheet, periodRange } from "@/lib/shared";
import { ExportButton, FilterSelect, MovementTable, PageHeader, PrintButton } from "@/components/common";
import { useSettings } from "@/lib/context";

const PAGE = 50;
const ALL = "all";

const TYPES = [
	{ value: ALL, label: "كل الأنواع" },
	{ value: "in", label: "توريد" },
	{ value: "return", label: "ترجيع" },
	{ value: "out", label: "صرف" },
	{ value: "transfer", label: "تحويل" },
	{ value: "waste", label: "تالف" },
	{ value: "adjust", label: "جرد" },
];

export default function MovementsPage({ adminActive = false }: { adminActive?: boolean }) {
	const { settings } = useSettings();
	const [warehouses, setWarehouses] = useState<Named[]>([]);
	const [departments, setDepartments] = useState<Named[]>([]);
	const [wh, setWh] = useState(ALL);
	const [dept, setDept] = useState(ALL);
	const [type, setType] = useState(ALL);
	const [period, setPeriod] = useState("all"); // all | day | month
	const [day, setDay] = useState("");
	const [rangeFrom, setRangeFrom] = useState("");
	const [rangeTo, setRangeTo] = useState("");
	const [month, setMonth] = useState("");
	const [search, setSearch] = useState("");
	const [offset, setOffset] = useState(0);
	const [rows, setRows] = useState<Movement[]>([]);
	const [total, setTotal] = useState(0);

	useEffect(() => {
		Promise.all([api.warehouses.list(true), api.departments.list(true)])
			.then(([w, d]) => {
				setWarehouses(w);
				setDepartments(d);
			})
			.catch((e) => toast.error(errMsg(e)));
	}, []);

	// أي تغيير في الفلاتر يعيد الصفحة إلى البداية
	useEffect(() => setOffset(0), [wh, dept, type, period, day, month, search, rangeFrom, rangeTo]);

	// الفلاتر الحالية (بدون ترقيم الصفحات) تُستخدم للعرض وللتصدير معاً
	const filters = useMemo(() => {
		let range: { from: string; to: string } | null = null;
		range = periodRange(period, day, month, rangeFrom, rangeTo);
		return {
			warehouseId: wh === ALL ? 0 : Number(wh),
			departmentId: dept === ALL ? 0 : Number(dept),
			type: type === ALL ? "" : type,
			from: range?.from ?? "",
			to: range?.to ?? "",
			search,
		};
	}, [wh, dept, type, period, day, month, search, rangeFrom, rangeTo]);

	const load = useCallback(async () => {
		try {
			const p = await api.movements.list({ ...filters, limit: PAGE, offset });
			setRows(p.rows);
			setTotal(p.total);
		} catch (e) {
			toast.error(errMsg(e));
		}
	}, [filters, offset]);

	useEffect(() => {
		void load();
	}, [load]);

	const pages = Math.max(1, Math.ceil(total / PAGE));
	const page = Math.floor(offset / PAGE) + 1;

	return (
		<div>
			<PageHeader title="سجل الحركات">
				<PrintButton
					build={() =>
						movementsSheet(
							filters,
							settings.dateDisplay,
							[
								wh === ALL ? "كل المستودعات" : warehouses.find((w) => String(w.id) === wh)?.name ?? "",
								dept === ALL ? "" : departments.find((d) => String(d.id) === dept)?.name ?? "",
								TYPES.find((t) => t.value === type)?.label ?? "",
								period === "day" && day ? `يوم ${day}` : period === "month" && month ? `شهر ${month}` : "كل الفترات",
							].filter((x) => x && x !== "كل الأنواع")
						)
					}
				/>
				<ExportButton run={() => api.exports.movements(filters)} />
			</PageHeader>

			<div className="mb-3 flex flex-wrap items-center gap-2">
				<FilterSelect
					value={wh}
					onChange={setWh}
					options={[
						{ value: ALL, label: "كل المستودعات" },
						...warehouses.map((w) => ({ value: String(w.id), label: w.name })),
					]}
				/>
				<FilterSelect
					value={dept}
					onChange={setDept}
					options={[
						{ value: ALL, label: "كل الأقسام" },
						...departments.map((d) => ({ value: String(d.id), label: d.name })),
					]}
				/>
				<FilterSelect value={type} onChange={setType} options={TYPES} />
				<FilterSelect
					className="w-32"
					value={period}
					onChange={setPeriod}
					options={[
						{ value: "all", label: "كل الفترات" },
						{ value: "day", label: "يوم" },
						{ value: "today", label: "اليوم" },
{ value: "week", label: "آخر 7 أيام" },
{ value: "month", label: "شهر" },
{ value: "custom", label: "فترة مخصصة" },
					]}
				/>
				{period === "custom" && (
<>
<Input type="date" dir="ltr" className="w-40" value={rangeFrom} onChange={(e) => setRangeFrom(e.target.value)} />
<Input type="date" dir="ltr" className="w-40" value={rangeTo} onChange={(e) => setRangeTo(e.target.value)} />
</>
)}
{period === "day" && (
					<Input type="date" dir="ltr" className="w-44" value={day} onChange={(e) => setDay(e.target.value)} />
				)}
				{period === "month" && (
					<Input type="month" dir="ltr" className="w-44" value={month} onChange={(e) => setMonth(e.target.value)} />
				)}
				<Input
					className="w-56"
					placeholder="بحث باسم الصنف…"
					value={search}
					onChange={(e) => setSearch(e.target.value)}
				/>
			</div>

			<Panel>
				<PanelHeader
					title="سجل الحركات"
					description="الحركات المطابقة للفلاتر الحالية"
					trailing={<PanelStat label="عدد النتائج"><span className="tabular">{total}</span></PanelStat>}
				/>
				<div className="p-2">
					<MovementTable rows={rows} adminActive={adminActive} onChanged={load} />
				</div>
				<PanelFooter className="flex items-center justify-between text-sm text-muted-foreground">
					<span className="tabular">إجمالي الحركات: {total}</span>
					<div className="flex items-center gap-2">
						<Button variant="outline" size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>السابق</Button>
						<span className="tabular">{page} / {pages}</span>
						<Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setOffset(offset + PAGE)}>التالي</Button>
					</div>
				</PanelFooter>
			</Panel>
		</div>
	);
}
