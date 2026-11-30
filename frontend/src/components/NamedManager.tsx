import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { errMsg, type Named, type NamedInput } from "@/lib/api";
import { Empty, Th } from "./common";

interface Api {
  list: (includeInactive: boolean) => Promise<Named[]>;
  save: (v: NamedInput) => Promise<void>;
  setActive: (id: number, active: boolean) => Promise<void>;
}

/** إدارة قائمة مسمّاة (مستودعات أو أقسام): إضافة، تعديل، تعطيل. */
export function NamedManager({
  title,
  singular,
  api,
  showCount,
  hint,
  onChange,
}: {
  title: string;
  singular: string;
  api: Api;
  showCount?: boolean;
  hint: string;
  onChange?: () => void;
}) {
  const [rows, setRows] = useState<Named[]>([]);
  const [showInactive, setShowInactive] = useState(false);
  const [edit, setEdit] = useState<{ open: boolean; row?: Named }>({ open: false });
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");

  const load = useCallback(async () => {
    try {
      setRows(await api.list(showInactive));
    } catch (e) {
      toast.error(errMsg(e));
    }
  }, [api, showInactive]);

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
      await api.save({ id: edit.row?.id ?? 0, name, notes });
      toast.success("تم الحفظ");
      setEdit({ open: false });
      await load();
      onChange?.();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  const toggle = async (row: Named) => {
    try {
      await api.setActive(row.id, !row.isActive);
      await load();
      onChange?.();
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
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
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
