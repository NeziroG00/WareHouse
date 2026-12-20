// الطبقة الوحيدة التي تتصل بـ bindings التي يولّدها Wails.
// إن تغيّر مسار الـ bindings في مشروعك فعدّل سطر الاستيراد هنا فقط.
import {
  BackupService,
  DashboardService,
  DepartmentService,
  ExportService,
  InventoryService,
  ItemService,
  MovementService,
  ReportService,
  SettingsService,
  WarehouseService,
  AdminService,
  ThermalService,
  SectionService,
} from "../../bindings/warehouse-app/internal/services";

export type AlertLevel = "ok" | "near" | "low";
export type MoveType = "in" | "out" | "transfer_out" | "transfer_in" | "waste" | "adjust" | "direct_purchase" | "correction";
export type MoveKind = "in" | "out" | "transfer" | "waste";
export type DateMode = "gregorian" | "hijri" | "both";

export interface Unit {
  id: number;
  name: string;
  factor: number;
}

export interface Item {
  id: number;
  warehouseId: number;
  warehouseName: string;
  name: string;
  baseUnit: string;
  balance: number;
  balanceText: string;
  minQty: number;
  minText: string;
  minInput: string;
  minInputUnit: string;
  warnPercent: number;
  alert: AlertLevel;
  isActive: boolean;
  hasMovements: boolean;
  units: Unit[];
}

export interface ItemInput {
  id: number;
  name: string;
  warehouseId: number;
  baseUnit: string;
  units: { name: string; factor: number }[];
  minQty: string;
  minUnit: string;
  warnPercent: number;
}

export interface Named {
  id: number;
  name: string;
  notes: string;
  isActive: boolean;
  itemCount: number;
}

export interface NamedInput {
  id: number;
  name: string;
  notes: string;
}

export interface Movement {
  id: number;
  itemId: number;
  itemName: string;
  warehouseId: number;
  warehouseName: string;
  type: MoveType;
  delta: number;
  deltaText: string;
  balanceAfterText: string;
  department: string;
  counterpartWarehouse: string;
  note: string;
  createdAt: string;
  unitCostMinor?: number | null;
  preDiscountMinor?: number | null;
  discountMinor?: number | null;
  supplierName?: string;
  invoiceNo?: string;
  freeName?: string;
  subType?: string; // return للترجيع من القسم، وفارغ لغيره
}

export interface MovementFilter {
  warehouseId: number;
  departmentId: number;
  itemId: number;
  type: string;
  from: string;
  to: string;
  search: string;
  limit: number;
  offset: number;
}

export interface MoveInput {
  itemId: number;
  qty: string;
  unitId: number;
  departmentId: number;
  toWarehouseId: number;
  note: string;
  purchasePriceMinor: number;
  lineDiscountMinor: number;
  discountPercentMilli: number;
  supplierName: string;
  invoiceNo: string;
  freeName: string;
}

export interface Dashboard {
  low: Item[];
  near: Item[];
  sectionPending: number;
  itemCount: number;
  warehouseCount: number;
  departmentCount: number;
  recent: Movement[];
}

export interface Settings {
  dateDisplay: DateMode;
  timeFormat: "12" | "24";
  defaultWarnPercent: number;
}

export interface BackupStatus {
  dir: string;
  lastBackupAt: string;
  files: { name: string; size: number; createdAt: string }[];
  secondaryDir: string;
  secondaryCount: number;
}

export interface ReportFilter {
  warehouseId: number;
  departmentId: number;
  from: string;
  to: string;
}

export interface QtyRow {
  department: string;
  itemId: number;
  itemName: string;
  warehouseName: string;
  baseUnit: string;
  total: number;
  totalText: string;
}

export interface Report {
  consumption: QtyRow[];
  waste: QtyRow[];
  counts: { type: string; count: number }[];
}

const call = <T>(p: unknown) => p as Promise<T>;
const list = <T>(p: unknown) => (p as Promise<T[] | null>).then((r) => r ?? []);

export interface SectionRow {
  id: number;
  name: string;
  mode: string;
}

export interface SectionItemFlag {
  id: number;
  name: string;
  baseUnit: string;
  returnable: boolean;
}

export interface SectionsConfig {
  postTime: string;
  departments: SectionRow[];
  items: SectionItemFlag[];
}

export interface ReturnRow {
  id: number;
  at: string;
  department: string;
  itemName: string;
  baseUnit: string;
  qty: number;
  note: string;
}

export interface PostPreviewRow {
  department: string;
  itemName: string;
  baseUnit: string;
  qty: number;
}

export interface StockLine {
  itemId: number;
  name: string;
  baseUnit: string;
  qty: number;
}

export const api = {
  sections: {
    config: () => call<SectionsConfig>(SectionService.Config()),
    setMode: (deptId: number, mode: string) => call<void>(SectionService.SetMode(deptId, mode)),
    setPostTime: (hhmm: string) => call<void>(SectionService.SetPostTime(hhmm)),
    setReturnable: (itemId: number, on: boolean) => call<void>(SectionService.SetReturnable(itemId, on)),
    stock: (deptId: number) => call<StockLine[]>(SectionService.Stock(deptId)),
    ret: (deptId: number, itemId: number, qty: number, note: string) =>
      call<number>(SectionService.Return(deptId, itemId, qty, note)),
    returnHistory: (limit: number) => call<ReturnRow[]>(SectionService.ReturnHistory(limit)),
    postPreview: () => call<PostPreviewRow[]>(SectionService.PostPreview()),
    postAll: () => call<number>(SectionService.PostAllNow()),
  },
  warehouses: {
    list: (includeInactive = false) => list<Named>(WarehouseService.List(includeInactive)),
    save: (v: NamedInput) => call<void>(WarehouseService.Save(v as never)),
    setActive: (id: number, active: boolean) => call<void>(WarehouseService.SetActive(id, active)),
    deleteEmpty: (id: number) => call<void>(WarehouseService.DeleteEmpty(id)),
  },
  departments: {
    list: (includeInactive = false) => list<Named>(DepartmentService.List(includeInactive)),
    save: (v: NamedInput) => call<void>(DepartmentService.Save(v as never)),
    setActive: (id: number, active: boolean) => call<void>(DepartmentService.SetActive(id, active)),
    deleteEmpty: (id: number) => call<void>(DepartmentService.DeleteEmpty(id)),
  },
  items: {
    list: (f: { warehouseId?: number; search?: string; includeInactive?: boolean } = {}) =>
      list<Item>(ItemService.List({ warehouseId: 0, search: "", includeInactive: false, ...f } as never)),
    create: (v: ItemInput) => call<Item>(ItemService.Create(v as never)),
    update: (v: ItemInput) => call<Item>(ItemService.Update(v as never)),
    setActive: (id: number, active: boolean) => call<void>(ItemService.SetActive(id, active)),
    deleteEmpty: (id: number) => call<void>(ItemService.DeleteEmpty(id)),
  },
  movements: {
    receive: (v: MoveInput) => call<{ itemName: string; balanceText: string }>(MovementService.Receive(v as never)),
    issue: (v: MoveInput) => call<{ itemName: string; balanceText: string }>(MovementService.Issue(v as never)),
    waste: (v: MoveInput) => call<{ itemName: string; balanceText: string }>(MovementService.Waste(v as never)),
    transfer: (v: MoveInput) => call<{ itemName: string; balanceText: string }>(MovementService.Transfer(v as never)),
    directPurchase: (v: MoveInput) => call<{ itemName: string; balanceText: string }>(MovementService.DirectPurchase(v as never)),
    correct: (id: number) => call<void>(MovementService.Correct(id)),
    adminDelete: (id: number) => call<void>(MovementService.AdminDelete(id)),
    list: (f: Partial<MovementFilter>) =>
      call<{ rows: Movement[] | null; total: number }>(
        MovementService.List({
          warehouseId: 0,
          departmentId: 0,
          itemId: 0,
          type: "",
          from: "",
          to: "",
          search: "",
          limit: 50,
          offset: 0,
          ...f,
        } as never),
      ).then((p) => ({ rows: p.rows ?? [], total: p.total })),
  },
  inventory: {
    apply: (v: { warehouseId: number; note: string; lines: { itemId: number; qty: string; unitId: number }[] }) =>
      call<{ adjusted: number; unchanged: number }>(InventoryService.Apply(v as never)),
  },
  dashboard: {
    get: () =>
      call<Dashboard>(DashboardService.Get()).then((d) => ({
        ...d,
        low: d.low ?? [],
        near: d.near ?? [],
        recent: d.recent ?? [],
      })),
  },
  settings: {
    get: () => call<Settings>(SettingsService.Get()),
    save: (v: Settings) => call<void>(SettingsService.Save(v as never)),
  },
  template: {
    /** نص JSON للقالب المحفوظ، أو "" إن لم يُحفظ قالب */
    get: () => call<string>(SettingsService.GetTemplate()),
    save: (json: string) => call<void>(SettingsService.SaveTemplate(json)),
  },
  reports: {
    get: (f: ReportFilter) =>
      call<Report>(ReportService.Get(f as never)).then((r) => ({
        consumption: r.consumption ?? [],
        waste: r.waste ?? [],
        counts: r.counts ?? [],
      })),
  },
  exports: {
    /** كل الحركات المطابقة للفلاتر (بدون ترقيم صفحات). يعيد المسار أو "" عند الإلغاء. */
    movements: (f: Partial<MovementFilter>) =>
      call<string>(
        ExportService.Movements({
          warehouseId: 0,
          departmentId: 0,
          itemId: 0,
          type: "",
          from: "",
          to: "",
          search: "",
          limit: 0,
          offset: 0,
          ...f,
        } as never),
      ),
    stock: (warehouseId = 0) => call<string>(ExportService.Stock(warehouseId)),
    report: (f: ReportFilter) => call<string>(ExportService.Report(f as never)),
    /** حفظ صورة PNG (base64 بدون الترويسة) عبر نافذة حفظ. يعيد المسار أو "" عند الإلغاء. */
    savePng: (name: string, base64: string) => call<string>(ExportService.SavePNG(name, base64)),
  },
  thermal: {
    print: (target: string, base64: string) => call<void>(ThermalService.Print(target, base64)),
  },
  backup: {
    status: () => call<BackupStatus>(BackupService.Status()).then((s) => ({ ...s, files: s.files ?? [] })),
    export: () => call<string>(BackupService.Export()),
    restore: () => call<string>(BackupService.Restore()),
    pickSecondary: () => call<string>(BackupService.PickSecondaryDir()),
    setSecondary: (dir: string) => call<void>(BackupService.SetSecondaryDir(dir)),
    guidePrompted: () => call<boolean>(BackupService.GuidePrompted()),
    markGuidePrompted: () => call<void>(BackupService.MarkGuidePrompted()),
    saveGuide: () => call<string>(BackupService.SaveGuide()),
    uiPrefs: () => call<string>(BackupService.UIPrefs()),
    setUIPrefs: (data: string) => call<void>(BackupService.SetUIPrefs(data)),
    traceEvent: (scope: string, action: string, data: string) => call<void>(BackupService.TraceEvent(scope, action, data)),
  },
  admin: {
    status: () => call<boolean>(AdminService.Status()),
    enter: (digits: string) => call<boolean>(AdminService.Enter(digits)),
    exit: () => call<void>(AdminService.Exit()),
  },
};

/** رسالة خطأ مقروءة من أي استثناء قادم من Go. */
export function errMsg(e: unknown): string {
  let m = e instanceof Error ? e.message : typeof e === "string" ? e : "حدث خطأ غير متوقع";
  const t = m.trim();
  if (t.startsWith("{")) {
    try {
      const j = JSON.parse(t);
      if (j && typeof j.message === "string") m = j.message;
    } catch {
      /* نترك النص كما هو */
    }
  }
  return m;
}
