#!/usr/bin/env bash
# يضبط رقم الإصدار من آخر commit يحمل اسم إصدار بصيغة v0.x.y.z، قبل البناء، بصمت.
# الاستخدام من جذر المشروع: scripts/set-version.sh
set -eu
cd "$(dirname "$0")/.."
LINE=$(git log -n 200 --format=%s 2>/dev/null | grep -m1 -E '^v[0-9]+(\.[0-9]+)+' || true)
[ -n "$LINE" ] || { echo "تعذّر العثور على اسم إصدار (v...) في سجل Git" >&2; exit 1; }
VERSION=$(printf '%s' "$LINE" | sed -E 's/^v([0-9]+(\.[0-9]+)+).*/\1/')
case "$VERSION" in
  *[!0-9.]*|"") echo "الإصدار المستخرج غير صالح: $VERSION" >&2; exit 1 ;;
esac
sed -i -E "s/^const appVersion = \"[^\"]*\"/const appVersion = \"$VERSION\"/" internal/services/appinfo.go
sed -i -E "s/^export const APP_VERSION = \"[^\"]*\";/export const APP_VERSION = \"$VERSION\";/" frontend/src/lib/version.ts
