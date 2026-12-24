#!/usr/bin/env bash
# البوابة الموسّعة: تشغّل كل حزم الخلفية بعمق (حالات حدّية وتشغيل عشوائي وضغط)،
# ثم تكتب تقريراً عربياً مختصراً في LOG_DIR. الاستخدام من جذر المشروع: scripts/full-test.sh
# مدة متوقعة: 10 إلى 20 دقيقة. لا تُعدَّل لتمرّ: الفشل يعني خللاً يُصلح.
set -u
cd "$(dirname "$0")/.." || exit 2

LOG_DIR="${LOG_DIR:-/tmp/warehouse-full}"
mkdir -p "$LOG_DIR"
REPORT="$LOG_DIR/تقرير-الاختبار-الكامل.md"
PACKAGES=(./internal/db/ ./internal/money/ ./internal/units/ ./internal/cash/calc/ ./internal/cash/ ./internal/stock/ ./internal/services/ ./internal/backup/ ./internal/thermal/)
FAILED=0
TOTAL_START=$(date +%s)

{
  echo "# تقرير الاختبار الكامل"
  echo
  echo "التاريخ: $(date '+%Y-%m-%d %H:%M')"
  echo "الجهاز: $(hostname) | نظام Go: $(go version 2>/dev/null | awk '{print $3}')"
  echo
  echo "| الحزمة | النتيجة | عدد الاختبارات | المدة | السجل |"
  echo "|---|---|---|---|---|"
} > "$REPORT"

for pkg in "${PACKAGES[@]}"; do
  name=$(echo "$pkg" | sed -E 's#^\./internal/##; s#/$##; s#/#-#g')
  log="$LOG_DIR/$name.log"
  start=$(date +%s)
  if go test "$pkg" -count=1 -timeout 1200s -v >"$log" 2>&1; then
    result="✓ نجحت"
  else
    result="✗ فشلت"
    FAILED=1
  fi
  dur=$(( $(date +%s) - start ))
  count=$(grep -c -- "^--- PASS" "$log" 2>/dev/null); count=${count:-0}
  fails=$(grep -c -- "^--- FAIL" "$log" 2>/dev/null); fails=${fails:-0}
  echo "| $pkg | $result | $count نجح، $fails فشل | ${dur}s | $log |" >> "$REPORT"
done

# الفحوص الثابتة وتطابق الإصدار تُعاد من البوابة القصيرة
if scripts/acceptance.sh >"$LOG_DIR/acceptance.log" 2>&1; then
  echo "| البوابة القصيرة (acceptance) | ✓ نجحت | — | — | $LOG_DIR/acceptance.log |" >> "$REPORT"
else
  echo "| البوابة القصيرة (acceptance) | ✗ فشلت | — | — | $LOG_DIR/acceptance.log |" >> "$REPORT"
  FAILED=1
fi

TOTAL=$(( $(date +%s) - TOTAL_START ))
{
  echo
  echo "المدة الكلية: ${TOTAL}s"
  echo
  if [ "$FAILED" -eq 0 ]; then
    echo "**النتيجة: كل الطبقات نجحت.**"
  else
    echo "**النتيجة: توجد طبقات فاشلة، راجع السجلات أعلاه قبل أي إصدار.**"
  fi
} >> "$REPORT"

cat "$REPORT"
exit "$FAILED"
