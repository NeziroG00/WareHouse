import { api } from "@/lib/api";
import { PageHeader } from "@/components/common";
import { NamedManager } from "@/components/NamedManager";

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
