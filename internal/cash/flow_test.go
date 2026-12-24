package cash

import (
	"path/filepath"
	"strings"
	"testing"

	"warehouse-app/internal/db"
)

func newTestManager(t *testing.T) *db.Manager {
	t.Helper()
	m, err := db.NewManager(filepath.Join(t.TempDir(), "t.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { m.Close() })
	return m
}

func TestFullFlow(t *testing.T) {
	m := newTestManager(t)
	sess := NewCashSessionService(m)
	exp := NewCashExpenseService(m)

	if cur, err := sess.Current(); err != nil || cur != nil {
		t.Fatalf("لا يجب أن توجد جلسة مفتوحة في البداية: %v %v", cur, err)
	}

	// تسجيل مصروفين: يُنشئ الأول الجلسة تلقائياً
	e1, err := exp.Add(ExpenseInput{Amount: "30", Purpose: "ماء", Note: "كراتين", CustomerName: "محمد", CustomerPhone: "0910000000", Remaining: "10"})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := exp.Add(ExpenseInput{Amount: "12.5", Purpose: "منظفات"}); err != nil {
		t.Fatal(err)
	}
	cur, err := sess.Current()
	if err != nil || cur == nil || cur.ExpensesMinor != 42500 || cur.ExpenseCount != 2 {
		t.Fatalf("الجلسة الحالية غير صحيحة: %+v %v", cur, err)
	}

	// المبلغ صفر مرفوض عند الإضافة
	if _, err := exp.Add(ExpenseInput{Amount: "0", Purpose: "x"}); err == nil {
		t.Fatal("كان يجب رفض مبلغ صفر")
	}

	// إغلاق بعجز بدون سبب مرفوض
	if _, err := sess.Close(CloseInput{Paper: "1000", Counted: "900"}); err == nil {
		t.Fatal("كان يجب اشتراط سبب العجز")
	}
	// الإغلاق الصحيح: المتوقع = 1000 − 42.5 = 957.5 ؛ الفعلي 950 → عجز 7.5
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "950", ShortageReason: "فكّة لم تُسجَّل"})
	if err != nil {
		t.Fatal(err)
	}
	c := closed.Closing
	if closed.Status != "closed" || c == nil || c.ExpectedMinor != 957500 || c.DiffMinor != -7500 || c.Status != "shortage" {
		t.Fatalf("نتيجة الإغلاق غير صحيحة: %+v", c)
	}
	if cur, _ := sess.Current(); cur != nil {
		t.Fatal("بعد الإغلاق يجب ألا توجد جلسة مفتوحة (تصفير سجل الصرف الحالي)")
	}

	// جلسة جديدة تبدأ بسجل صرف فارغ
	e3, err := exp.Add(ExpenseInput{Amount: "5", Purpose: "أكياس"})
	if err != nil {
		t.Fatal(err)
	}
	if cur, _ := sess.Current(); cur == nil || cur.ExpensesMinor != 5000 || cur.ID == closed.ID {
		t.Fatalf("جلسة جديدة متوقعة: %+v", cur)
	}
	_ = e3

	// تصحيح مصروف في جلسة مغلقة: مسموح في هذا السيناريو لأنه بالوضع الإداري (القيد للمستخدم العادي يُختبر في closed_correction_test)
	oldAdmin := AdminAllowed
	AdminAllowed = func() bool { return true }
	t.Cleanup(func() { AdminAllowed = oldAdmin })
	// تصحيح مصروف في جلسة مغلقة: يظهر مصحَّحاً مع المبلغ الأصلي، ويتغيّر الفرق الحالي ويُعلَّم أنه تغيّر بعد الإغلاق
	if _, err := exp.Correct(CorrectExpenseInput{ID: e1.ID, Amount: "20", Purpose: "ماء", Note: "كراتين"}); err == nil {
		t.Fatal("كان يجب اشتراط سبب التصحيح")
	}
	fixed, err := exp.Correct(CorrectExpenseInput{ID: e1.ID, Amount: "20", Purpose: "ماء", Note: "كراتين", Reason: "كُتب المبلغ خطأ"})
	if err != nil {
		t.Fatal(err)
	}
	if !fixed.Corrected || fixed.AmountMinor != 20000 || fixed.OriginalAmountMinor != 30000 || len(fixed.History) != 1 {
		t.Fatalf("التصحيح غير صحيح: %+v", fixed)
	}
	again, err := sess.Get(closed.ID)
	if err != nil {
		t.Fatal(err)
	}
	// المتوقع الجديد = 1000 − 32.5 = 967.5 ؛ الفعلي 950 → −17.5 ، والمسجَّل −7.5
	if again.Closing.DiffMinor != -17500 || again.Closing.RecordedDiffMinor != -7500 || !again.Closing.Stale {
		t.Fatalf("الفرق بعد التصحيح غير صحيح: %+v", again.Closing)
	}

	// لا تغيير = خطأ
	if _, err := exp.Correct(CorrectExpenseInput{ID: e1.ID, Amount: "20", Purpose: "ماء", Note: "كراتين", Reason: "x"}); err == nil {
		t.Fatal("كان يجب رفض تصحيح لا يغيّر شيئاً")
	}

	// إلغاء مصروف بتصحيحه إلى صفر
	voided, err := exp.Correct(CorrectExpenseInput{ID: e1.ID, Amount: "0", Purpose: "ماء", Note: "كراتين", Reason: "سُجّل مرتين"})
	if err != nil || !voided.Voided || voided.OriginalAmountMinor != 30000 {
		t.Fatalf("الإلغاء غير صحيح: %+v %v", voided, err)
	}

	// تصحيح الإغلاق نفسه
	fixedClose, err := sess.CorrectClosing(CorrectClosingInput{
		ClosingID: c.ID, Paper: "1000", Counted: "962.5", ShortageReason: "فكّة", Reason: "عُدّ الدرج مجدداً",
	})
	if err != nil {
		t.Fatal(err)
	}
	if fc := fixedClose.Closing; fc.CountedMinor != 962500 || !fc.Corrected || len(fc.History) != 1 || fc.History[0].Before.CountedMinor != 950000 {
		t.Fatalf("تصحيح الإغلاق غير صحيح: %+v", fc)
	}

	// الحذف ممنوع نهائياً
	if _, err := m.DB().Exec(`DELETE FROM cash_expenses WHERE id = ?`, e1.ID); err == nil || !strings.Contains(err.Error(), "لا يمكن حذف") {
		t.Fatalf("كان يجب منع الحذف: %v", err)
	}

	// سجل التصحيحات وتقرير الفترة
	page, err := NewCashCorrectionService(m).List(CorrectionFilter{})
	if err != nil || page.Total != 3 {
		t.Fatalf("عدد التصحيحات المتوقع 3: %+v %v", page, err)
	}
	rep, err := NewCashReportService(m).Get(ReportFilter{})
	if err != nil || len(rep.Days) == 0 || rep.Totals.Corrections != 3 {
		t.Fatalf("التقرير غير صحيح: %+v %v", rep, err)
	}
}
