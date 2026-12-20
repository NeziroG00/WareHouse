import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui";
import { ConfirmDialog, Empty, PageHeader, Th } from "@/components/common";
import { api, errMsg, type Named, type NamedInput } from "@/lib/api";

interface NamedApi {
  list: (includeInactive: boolean) => Promise<Named[]>;
  save: (v: NamedInput) => Promise<void>;
  setActive: (id: number, active: boolean) => Promise<void>;
  deleteEmpty: (id: number) => Promise<void>;
}

/** إدارة قائمة مسمّاة (مستودعات أو أقسام): إضافة، تعديل، تعطيل. */
function NamedManager({
  title,
  singular,
  api: targetApi,
  showCount,
  hint,
}: {
  title: string;
  singular: string;
  api: NamedApi;
  showCount?: boolean;
  hint: string;
}) {
  const [rows, setRows] = useState<Named[]>([]);
  const [showInactive, setShowInactive] = useState(false);
  const [edit, setEdit] = useState<{ open: boolean; row?: Named }>({ open: false });
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");

  const load = useCallback(async () => {
    try {
      setRows(await targetApi.list(showInactive));
    } catch (e) {
      toast.error(errMsg(e));
    }
  }, [targetApi, showInactive]);

  useEffect(() => {
    void load();
  }, [load]);

  const openEdit = (row?: Named) => {
    setName(row?.name ?? "");
    setNotes(row?.notes ?? "");
    setEdit({ open: true, row });
  };

  const save = async () => {
    try {
      await targetApi.save({ id: edit.row?.id ?? 0, name, notes });
      toast.success("تم الحفظ");
      setEdit({ open: false });
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const [adminOn, setAdminOn] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Named | null>(null);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => {
    const sync = () => {
      api.admin.status().then(setAdminOn).catch(() => setAdminOn(false));
    };
    sync();
    window.addEventListener("admin:state", sync);
    return () => window.removeEventListener("admin:state", sync);
  }, []);

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await targetApi.deleteEmpty(pendingDelete.id);
      toast.success("تم الحذف نهائياً");
      setPendingDelete(null);
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setDeleting(false);
    }
  };

  const toggle = async (row: Named) => {
    try {
      await targetApi.setActive(row.id, !row.isActive);
      await load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <div>
          <CardTitle>{title}</CardTitle>
          <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
        </div>
        <Button size="sm" onClick={() => openEdit()}>
          <Plus className="size-4" /> {singular} جديد
        </Button>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <Empty>لا توجد عناصر بعد. أضف {singular} للبدء.</Empty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <Th>الاسم</Th>
                <Th>ملاحظات</Th>
                {showCount && <Th>الأصناف</Th>}
                <Th className="w-40" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id} className={r.isActive ? "" : "opacity-60"}>
                  <TableCell className="font-medium">
                    {r.name} {!r.isActive && <Badge variant="secondary">معطّل</Badge>}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{r.notes || "—"}</TableCell>
                  {showCount && <TableCell className="tabular">{r.itemCount}</TableCell>}
                  <TableCell>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="sm" onClick={() => openEdit(r)}>
                        <Pencil className="size-4" /> تعديل
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => toggle(r)}>
                        {r.isActive ? "تعطيل" : "تفعيل"}
                      </Button>
                      {adminOn && (
                        <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setPendingDelete(r)}>
                          حذف نهائي
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <ConfirmDialog
          open={pendingDelete !== null}
          onOpenChange={(o) => !o && !deleting && setPendingDelete(null)}
          title="حذف نهائي"
          description={`سيُحذف «${pendingDelete?.name ?? ""}» نهائياً. لا يُحذف إلا إن كان فارغاً بلا أي حركة. هل تريد المتابعة؟`}
          confirmLabel="حذف نهائي"
          destructive
          busy={deleting}
          onConfirm={confirmDelete}
        />
        <label className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
          إظهار المعطّلة
        </label>
      </CardContent>

      <Dialog open={edit.open} onOpenChange={(o) => setEdit({ ...edit, open: o })}>
        <DialogContent className="max-w-md">
          <DialogHeader className="sm:text-start">
            <DialogTitle>{edit.row ? `تعديل ${singular}` : `${singular} جديد`}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>الاسم</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
            </div>
            <div className="space-y-1.5">
              <Label>ملاحظات (اختياري)</Label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:justify-start">
            <Button onClick={save}>حفظ</Button>
            <Button variant="outline" onClick={() => setEdit({ open: false })}>
              إلغاء
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

export default function LookupsPage() {
  return (
    <div>
      <PageHeader title="المستودعات والأقسام" />
      <div className="space-y-5">
        <NamedManager
          title="المستودعات"
          singular="مستودع"
          api={api.warehouses}
          showCount
          hint="أماكن التخزين: مثل مستودع الثلاجة، البهارات والمواد الجافة، المستودع الرئيسي."
        />
        <NamedManager
          title="الأقسام"
          singular="قسم"
          api={api.departments}
          hint="الجهات المستهلكة التي تُصرف لها البضاعة: مثل العصائر، المطبخ، المخبوزات."
        />
      </div>
    </div>
  );
}
