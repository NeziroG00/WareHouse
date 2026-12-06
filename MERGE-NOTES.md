# ملاحظات دمج BoxMUT في برنامج المخزن

انسخ محتويات هذا الأرشيف فوق مشروع المخزن (يستبدل الملفات المعدّلة ويضيف الجديدة). لا يوجد ما يُحذف.

## بعد النسخ، نفّذ بالترتيب

```bash
go mod tidy
wails3 generate bindings        # يولّد frontend/bindings/warehouse-app/internal/cash
go test ./internal/...
cd frontend && npm ci && npm run build
```

> لم أستطع تجميع المشروع أو تشغيل الاختبارات في بيئتي (لا إنترنت ولا Go)، فهذه أول مرة يُجمَّع فيها الدمج. إن ظهر خطأ فأرسله لي كما هو.

## الملفات

**ملفات معدّلة:** `README.md`، `frontend/src/App.tsx`، `frontend/src/app.css`، `frontend/src/components/common.tsx`، `frontend/src/pages/Settings.tsx`، `internal/db/db.go`، `main.go`

**ملفات جديدة:** `.github/copilot-instructions.md`، `AGENTS.md`، `CLAUDE.md`، `corners_other.go`، `corners_windows.go`، `frontend/src/cash/api.ts`، `frontend/src/cash/components/CashSettingsCard.tsx`، `frontend/src/cash/components/CloseDialog.tsx`، `frontend/src/cash/components/CorrectClosingDialog.tsx`، `frontend/src/cash/components/CorrectionView.tsx`، `frontend/src/cash/components/ExpenseDialog.tsx`، `frontend/src/cash/components/SessionCard.tsx`، `frontend/src/cash/dates.ts`، `frontend/src/cash/money.ts`، `frontend/src/cash/pages/Corrections.tsx`، `frontend/src/cash/pages/Current.tsx`، `frontend/src/cash/pages/Days.tsx`، `frontend/src/cash/pages/Reports.tsx`، `frontend/src/cash/settings.tsx`، `frontend/src/cash/sheets.ts`، `frontend/src/cash/ui.tsx`، `internal/cash/calc/calc.go`، `internal/cash/calc/calc_test.go`، `internal/cash/common.go`، `internal/cash/corrections.go`، `internal/cash/dialogs.go`، `internal/cash/dto.go`، `internal/cash/expenses.go`، `internal/cash/export.go`، `internal/cash/flow_test.go`، `internal/cash/reports.go`، `internal/cash/sessions.go`، `internal/cash/settings.go`، `internal/cash/store.go`، `internal/db/cash_migration_test.go`، `internal/db/migration_v3_cash.sql`، `internal/money/money.go`، `internal/money/money_test.go`

## ما يجب مراجعته يدوياً

1. **قاعدة البيانات الحالية:** عند أول تشغيل يُرقّى المخطط تلقائياً من v2 إلى v3 (تُضاف جداول `cash_*` فقط، دون المساس ببيانات المخزن). خذ نسخة احتياطية قبل أول تشغيل.
2. **حقل `NonClientRegionSupport`** في `main.go`: إن ظهر خطأ بناء أنه غير معروف فإصدار Wails عندك لا يدعمه؛ احذف ذلك الحقل فقط.
3. **`.github/copilot-instructions.md`** نسخة من `AGENTS.md`؛ عدّل `AGENTS.md` (الأصل) ثم انسخه.
