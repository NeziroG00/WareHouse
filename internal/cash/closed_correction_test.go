package cash

import (
	"testing"

	"warehouse-app/internal/db"
)

// تصحيح مصروف بعد إغلاق جلسته: مرفوض للمستخدم العادي، ومسموح بالوضع الإداري أو بإذن محفوظ من المدير.

// closedSessionExpenseID يفتح جلسة، يضيف مصروفاً، يغلقها بلا عجز، ويعيد معرّف المصروف.
func closedSessionExpenseID(t *testing.T, m *db.Manager) int64 {
	t.Helper()
	sess := NewCashSessionService(m)
	exp := NewCashExpenseService(m)
	ensureOpenSession(sess)
	if _, err := exp.Add(ExpenseInput{Amount: "100", Purpose: "مصروف للإغلاق"}); err != nil {
		t.Fatal(err)
	}
	if _, err := sess.Close(CloseInput{Paper: "0", Counted: "0"}); err != nil {
		t.Fatal(err)
	}
	var id int64
	if err := m.DB().QueryRow(`SELECT id FROM cash_expenses ORDER BY id DESC LIMIT 1`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

func TestCashExpenseCorrectionAfterCloseRefusedByDefault(t *testing.T) {
	m := newTestManager(t)
	id := closedSessionExpenseID(t, m)
	exp := NewCashExpenseService(m)
	_, err := exp.Correct(CorrectExpenseInput{ID: id, Amount: "200", Purpose: "مصروف للإغلاق", Reason: "تصحيح"})
	if err == nil {
		t.Fatal("تصحيح مصروف بعد الإغلاق يجب أن يُرفض للمستخدم العادي")
	}
	checkCashInvariants(t, m, "بعد رفض التصحيح بعد الإغلاق")
}

func TestCashExpenseCorrectionAfterCloseAllowedWithGrant(t *testing.T) {
	m := newTestManager(t)
	id := closedSessionExpenseID(t, m)
	if _, err := m.DB().Exec(`INSERT INTO settings(key, value) VALUES ('allow_correct_closed', '1')`); err != nil {
		t.Fatal(err)
	}
	exp := NewCashExpenseService(m)
	if _, err := exp.Correct(CorrectExpenseInput{ID: id, Amount: "200", Purpose: "مصروف للإغلاق", Reason: "تصحيح بإذن"}); err != nil {
		t.Fatalf("التصحيح بإذن المدير يجب أن ينجح: %v", err)
	}
	checkCashInvariants(t, m, "بعد التصحيح بالإذن")
}

func TestCashExpenseCorrectionAfterCloseAllowedInAdminMode(t *testing.T) {
	m := newTestManager(t)
	id := closedSessionExpenseID(t, m)
	old := AdminAllowed
	AdminAllowed = func() bool { return true }
	t.Cleanup(func() { AdminAllowed = old })
	exp := NewCashExpenseService(m)
	if _, err := exp.Correct(CorrectExpenseInput{ID: id, Amount: "300", Purpose: "مصروف للإغلاق", Reason: "تصحيح إداري"}); err != nil {
		t.Fatalf("التصحيح في الوضع الإداري يجب أن ينجح: %v", err)
	}
}

func TestCashExpenseCorrectionOnOpenSessionUnaffected(t *testing.T) {
	m := newTestManager(t)
	sess := NewCashSessionService(m)
	exp := NewCashExpenseService(m)
	ensureOpenSession(sess)
	if _, err := exp.Add(ExpenseInput{Amount: "100", Purpose: "جلسة مفتوحة"}); err != nil {
		t.Fatal(err)
	}
	var id int64
	if err := m.DB().QueryRow(`SELECT id FROM cash_expenses ORDER BY id DESC LIMIT 1`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	if _, err := exp.Correct(CorrectExpenseInput{ID: id, Amount: "150", Purpose: "جلسة مفتوحة", Reason: "تصحيح"}); err != nil {
		t.Fatalf("التصحيح في جلسة مفتوحة يجب أن ينجح: %v", err)
	}
}
