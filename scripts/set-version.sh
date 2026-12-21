#!/usr/bin/env bash
# يضبط رقم الإصدار من آخر وسم Git قبل البناء، بصمت. الاستخدام من جذر المشروع: scripts/set-version.sh
set -eu
cd "$(dirname "$0")/.."
TAG=$(git describe --tags --abbrev=0 2>/dev/null || true)
[ -n "$TAG" ] || { echo "تعذّر قراءة الوسم من Git" >&2; exit 1; }
VERSION="${TAG#v}"
sed -i -E "s/^const appVersion = \"[^\"]*\"/const appVersion = \"$VERSION\"/" internal/services/appinfo.go
