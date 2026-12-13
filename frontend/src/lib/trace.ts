import { api } from "@/lib/api";

/** يسجّل حدثاً من الواجهة في سجل الاستخدام. لا يوقف الواجهة إن فشل التسجيل. */
export function trace(scope: string, action: string, data: Record<string, unknown> = {}): void {
  api.backup.traceEvent(scope, action, JSON.stringify(data)).catch(() => undefined);
}
