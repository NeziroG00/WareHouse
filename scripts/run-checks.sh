#!/usr/bin/env bash
# تشغيل تدريجي لحزمة أو فلتر، يعرض كل اختبار لحظة انتهائه.
# الاستخدام: scripts/run-checks.sh [الحزمة] [الفلتر]
# أمثلة: scripts/run-checks.sh ./internal/cash/ "Rename"
#        scripts/run-checks.sh ./... "."
set -u
cd "$(dirname "$0")/.." || exit 2

PKG="${1:-./internal/cash/}"
RUN="${2:-.}"
LOG_DIR="${LOG_DIR:-/tmp/warehouse-checks}"
mkdir -p "$LOG_DIR"
LOG="$LOG_DIR/run-checks.log"
START=$(date +%s)
stamp() { echo "[$(date +%H:%M:%S) +$(( $(date +%s) - START ))s] $*"; }

stamp "بدء الفحص: الحزمة=$PKG الفلتر=$RUN"

N=$(go test "$PKG" -list "$RUN" 2>/dev/null | grep -c '^Test')
if [ "$N" -eq 0 ]; then
  stamp "✗ لا توجد اختبارات مطابقة للفلتر «$RUN» في $PKG"
  exit 1
fi
stamp "عدد الاختبارات المطابقة: $N"

# رسالة دورية تثبت أن الاختبار ما زال يعمل (البناء الأول قد يطول)
( while true; do sleep 30; stamp "  ... ما زال الاختبار يعمل"; done ) &
HEARTBEAT=$!
trap 'pkill -P "$HEARTBEAT" 2>/dev/null; kill "$HEARTBEAT" 2>/dev/null' EXIT

go test "$PKG" -run "$RUN" -count=1 -timeout 600s -v 2>&1 | tee "$LOG" | while IFS= read -r line; do
  case "$line" in
    *"=== RUN"*)  stamp "  ▶ ${line#*=== RUN }" ;;
    *"--- PASS"*)  stamp "  ✓ ${line#*--- PASS: }" ;;
    *"--- FAIL"*)  stamp "  ✗ ${line#*--- FAIL: }" ;;
    *_test.go*)   echo "      $line" ;;
    FAIL*|ok*|PASS*|panic*) stamp "$line" ;;
  esac
done
RESULT=${PIPESTATUS[0]}

stamp "انتهى. المدة الكلية $(( $(date +%s) - START ))s | السجل: $LOG"
exit "$RESULT"
