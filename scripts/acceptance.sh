#!/usr/bin/env bash
# بوابة القبول: تفحص التنسيق والخلفية والواجهة وقواعد المشروع، ثم تُرجع 0 فقط إذا نجحت كل الخطوات.
# الاستخدام من جذر المشروع: scripts/acceptance.sh
# السجلات تُكتب في LOG_DIR (الافتراضي /tmp/warehouse-checks).
set -u
cd "$(dirname "$0")/.." || exit 2

LOG_DIR="${LOG_DIR:-/tmp/warehouse-checks}"
mkdir -p "$LOG_DIR"
FAILED=0
START=$(date +%s)

step() { printf "\n== %s\n" "$1"; }
ok()   { printf "   ✓ %s\n" "$1"; }
bad()  { printf "   ✗ %s\n" "$1"; FAILED=1; }

# count_tests يعيد عدد الاختبارات المطابقة للفلتر دون تشغيلها.
count_tests() {
  go test "$1" -list "$2" 2>/dev/null | grep -c '^Test'
}

# run_go_tests: ينجح فقط إذا وُجد اختبار مطابق، ونُفِّذ فعلاً، ولم يفشل أي منها.
run_go_tests() {
  local label="$1" pkg="$2" pattern="$3"
  local log="$LOG_DIR/$(echo "$label" | tr ' /' '__').log"
  local n
  n=$(count_tests "$pkg" "$pattern")
  if [ "$n" -eq 0 ]; then
    bad "$label: لا توجد اختبارات مطابقة للفلتر «$pattern»، ولن نعتبر ذلك نجاحاً"
    return
  fi
  if go test "$pkg" -run "$pattern" -count=1 -timeout 600s -v >"$log" 2>&1 \
     && ! grep -q -- "--- FAIL" "$log" \
     && [ "$(grep -c -- "^--- PASS" "$log")" -gt 0 ]; then
    ok "$label: $n اختبار تمر"
  else
    bad "$label: فشل (التفاصيل في $log)"
  fi
}

step "1) التنسيق (gofmt)"
BAD=$(gofmt -l internal main.go 2>/dev/null)
if [ -z "$BAD" ]; then ok "التنسيق سليم"; else bad "ملفات غير منسقة: $(echo "$BAD" | tr '\n' ' ')"; fi

step "2) الفحص الثابت (go vet)"
if go vet ./... >"$LOG_DIR/vet.log" 2>&1; then ok "go vet سليم"; else bad "go vet وجد مشكلة (انظر $LOG_DIR/vet.log)"; fi

step "3) ميزات تغيير اسم الحساب"
run_go_tests "تغيير الاسم" ./internal/cash/ "Rename"

step "4) الحذف النهائي وحراسة الوضع الإداري"
run_go_tests "الحذف النهائي" ./internal/services/ "DeleteEmpty|DeleteItem|DeleteWarehouse|DeleteDepartment|DeleteRequires"

step "5) الترجيع والأقسام"
run_go_tests "الأقسام" ./internal/services/ "Section|Return|PostAll"

step "6) كل اختبارات الخلفية"
step "5b) تصحيح الحركات والتسديدات"
run_go_tests "تصحيح التسديدات والديون" ./internal/cash/ "Correct"
run_go_tests "تصحيح حركات المخزن والقسم" ./internal/stock/ "Correct"

run_go_tests "الخلفية كاملة" ./internal/... "."

step "7) ربط الواجهة بالخلفية (bindings)"
for name in RenameAccount DeleteEmpty; do
  if grep -rq "$name" frontend/bindings 2>/dev/null; then ok "$name موجود في bindings"
  else bad "$name غير موجود: شغّل wails3 generate bindings -ts"; fi
done

step "8) الواجهة: ترجمة وبناء"
if (cd frontend && npx tsc --noEmit >"$LOG_DIR/tsc.log" 2>&1); then ok "tsc يمر"; else bad "tsc فشل ($LOG_DIR/tsc.log)"; fi
if (cd frontend && npx vite build >"$LOG_DIR/vite.log" 2>&1); then ok "vite build يمر"; else bad "vite build فشل ($LOG_DIR/vite.log)"; fi

step "9) قواعد الواجهة"
if grep -rnE "window\.(prompt|alert)\(|(^|[^A-Za-z0-9_.])(prompt|alert)\(" frontend/src --include=*.tsx --include=*.ts >"$LOG_DIR/dialogs.log" 2>&1 && [ -s "$LOG_DIR/dialogs.log" ]; then
  bad "وُجد prompt أو alert في الواجهة (انظر $LOG_DIR/dialogs.log)"
else
  ok "لا يوجد prompt أو alert"
fi
# نطابق نص الزر فقط (بعد علامة > أو " أو بداية السطر)، لا رسائل النجاح مثل «تم الحذف نهائياً»
ADMIN_FILES=$(grep -rlE '(^|[>"])[[:space:]]*حذف نهائي' frontend/src --include=*.tsx 2>/dev/null)
if [ -z "$ADMIN_FILES" ]; then
  bad "لم يُعثر على زر الحذف النهائي في الواجهة"
else
  for f in $ADMIN_FILES; do
    if grep -q "adminOn" "$f"; then ok "$(basename "$f"): زر الحذف النهائي مرتبط بـ adminOn"
    else bad "$(basename "$f"): زر الحذف النهائي غير محصور بالوضع الإداري"; fi
  done
fi

step "10) قواعد المال (بلا أرقام عشرية في الصندوق والحسابات)"
if grep -n "float32\|float64" internal/cash/*.go | grep -v "_test.go" >"$LOG_DIR/float.log" && [ -s "$LOG_DIR/float.log" ]; then
  bad "وُجد float في كود الصندوق (انظر $LOG_DIR/float.log)"
else
  ok "لا يوجد float في كود الصندوق"
fi

step "11) تطابق رقم الإصدار (مصدر واحد)"
SRC_V=$(grep -oE 'const appVersion = "[^"]*"' internal/services/appinfo.go | cut -d'"' -f2)
UI_V=$(grep -oE 'APP_VERSION = "[^"]*"' frontend/src/lib/version.ts | cut -d'"' -f2)
GIT_V=$(git log -n 200 --format=%s 2>/dev/null | grep -m1 -E '^v[0-9]+(\.[0-9]+)+' | sed -E 's/^v([0-9]+(\.[0-9]+)+).*/\1/')
if [ -n "$SRC_V" ] && [ "$SRC_V" = "$UI_V" ] && [ "$SRC_V" = "$GIT_V" ]; then
  ok "الإصدار $SRC_V في الخلفية والواجهة وسجل Git"
else
  bad "الإصدار غير متطابق: الخلفية=$SRC_V الواجهة=$UI_V آخر commit=$GIT_V (شغّل scripts/set-version.sh)"
fi

echo
echo "المدة: $(( $(date +%s) - START ))s | السجلات: $LOG_DIR"
if [ "$FAILED" -eq 0 ]; then echo "النتيجة: كل الخطوات نجحت ✓"; else echo "النتيجة: توجد خطوات فاشلة ✗"; fi
exit "$FAILED"
