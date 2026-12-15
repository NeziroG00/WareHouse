#!/usr/bin/env bash
# فحص تدريجي يُظهر كل خطوة ونتيجتها لحظة حدوثها.
# الاستخدام: scripts/run-checks.sh [الحزمة] [فلتر_الاختبارات]
# أمثلة: scripts/run-checks.sh ./internal/cash/ "Journey|Outstanding"
#        scripts/run-checks.sh ./... "."
set -u
cd "$(dirname "$0")/.."
PKG="${1:-./internal/cash/}"
RUN="${2:-.}"
START=$(date +%s)
stamp() { echo "[$(date +%H:%M:%S) +$(( $(date +%s) - START ))s] $*"; }

stamp "بدء الفحص: الحزمة=$PKG الفلتر=$RUN"

stamp "1/3 التنسيق (gofmt)"
BAD=$(gofmt -l internal main.go 2>/dev/null)
if [ -n "$BAD" ]; then stamp "  تنبيه: ملفات غير منسقة: $BAD"; else stamp "  ✓ التنسيق سليم"; fi

stamp "2/3 الفحص الثابت (go vet)"
if go vet "$PKG"; then stamp "  ✓ go vet سليم"; else stamp "  ✗ go vet وجد مشكلة، توقفت هنا"; exit 1; fi

stamp "3/3 الاختبارات (قد يطول البناء الأول دقائق)"
# رسالة دورية تثبت أن العملية ما زالت تعمل
( while sleep 30; do stamp "  ... ما زال الاختبار يعمل"; done ) &
HEARTBEAT=$!
go test "$PKG" -run "$RUN" -count=1 -timeout 600s -v 2>&1 | while IFS= read -r line; do
  case "$line" in
    *"=== RUN"*)  stamp "  ▶ ${line#*=== RUN }" ;;
    *"--- PASS"*)  stamp "  ✓ ${line#*--- PASS: }" ;;
    *"--- FAIL"*)  stamp "  ✗ ${line#*--- FAIL: }" ;;
    *_test.go*)    echo "      $line" ;;
    FAIL*|ok*|PASS*|panic*) stamp "$line" ;;
  esac
done
RESULT=${PIPESTATUS[0]}
kill "$HEARTBEAT" 2>/dev/null
wait "$HEARTBEAT" 2>/dev/null
stamp "انتهى. المدة الكلية $(( $(date +%s) - START ))s"
exit "$RESULT"
