#!/usr/bin/env bash
# سكربت القبول: يتحقق من ميزات الترجيع والأقسام وتغيير الاسم والحذف النهائي.
# الاستخدام من جذر المشروع: scripts/acceptance.sh
# يُرجع 0 إن نجحت كل الخطوات، وغير 0 عند أي فشل.
set -u
cd "$(dirname "$0")/.."
FAILED=0
step() { printf "\n== %s\n" "$1"; }
ok()   { printf "   ✓ %s\n" "$1"; }
bad()  { printf "   ✗ %s\n" "$1"; FAILED=1; }

step "1) التنسيق (gofmt)"
BAD=$(gofmt -l internal main.go 2>/dev/null)
[ -z "$BAD" ] && ok "التنسيق سليم" || bad "ملفات غير منسقة: $BAD"

step "2) اختبارات تغيير اسم الحساب"
if go test ./internal/cash/ -run "Rename" -count=1 >/tmp/acc-rename.log 2>&1; then ok "اختبارات تغيير الاسم تمر"; else bad "فشل تغيير الاسم (التفاصيل في /tmp/acc-rename.log)"; fi

step "3) اختبارات الحذف النهائي وحراسة الوضع الإداري"
if go test ./internal/services/ -run "DeleteEmpty|DeleteItem|DeleteWarehouse|DeleteDepartment|DeleteRequires" -count=1 >/tmp/acc-delete.log 2>&1; then ok "قواعد الحذف والحراسة تمر"; else bad "فشل الحذف (التفاصيل في /tmp/acc-delete.log)"; fi

step "4) اختبارات الصندوق والحسابات كاملة"
if go test ./internal/cash/... -count=1 >/tmp/acc-cash.log 2>&1; then ok "حزمة الصندوق تمر"; else bad "فشل الصندوق (التفاصيل في /tmp/acc-cash.log)"; fi

step "5) الأوامر الكاملة للخلفية (go vet)"
if go vet ./internal/... >/tmp/acc-vet.log 2>&1; then ok "go vet سليم"; else bad "go vet وجد مشكلة (/tmp/acc-vet.log)"; fi

step "6) ربط الواجهة بالخلفية (bindings)"
for name in RenameAccount DeleteEmpty; do
  if grep -rq "$name" frontend/bindings 2>/dev/null; then ok "$name موجود في bindings"; else bad "$name غير موجود: شغّل wails3 generate bindings -ts"; fi
done

step "7) الواجهة: ترجمة وبناء"
if (cd frontend && npx tsc --noEmit >/tmp/acc-tsc.log 2>&1); then ok "tsc يمر"; else bad "tsc فشل (/tmp/acc-tsc.log)"; fi
if (cd frontend && npx vite build >/tmp/acc-vite.log 2>&1); then ok "vite build يمر"; else bad "vite build فشل (/tmp/acc-vite.log)"; fi

step "8) قواعد الواجهة (بلا نوافذ المتصفح)"
if grep -rn "window\.prompt\|window\.alert\|[^a-zA-Z.]alert(" frontend/src --include=*.tsx --include=*.ts >/tmp/acc-prompt.log 2>&1 && [ -s /tmp/acc-prompt.log ]; then bad "وُجد prompt أو alert في الواجهة"; else ok "لا يوجد prompt أو alert"; fi

step "9) زر الحذف النهائي محصور بالوضع الإداري"
for f in frontend/src/pages/Lookups.tsx frontend/src/components/ItemDialog.tsx; do
  if grep -q "حذف نهائي" "$f" && grep -q "adminOn" "$f"; then ok "$(basename "$f"): الزر مرتبط بـ adminOn"; else bad "$(basename "$f"): زر الحذف غير مرتبط بالوضع الإداري"; fi
done

echo
if [ "$FAILED" -eq 0 ]; then echo "النتيجة: كل الخطوات نجحت ✓"; else echo "النتيجة: توجد خطوات فاشلة ✗"; fi
exit "$FAILED"
