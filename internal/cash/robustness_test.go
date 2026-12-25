package cash

import (
	"fmt"
	"math/rand"
	"testing"
	"time"

	"warehouse-app/internal/db"
)

// اختبارات متانة الصندوق: ثوابت تُفحص بعد كل عملية، وتشغيل عشوائي بجذر ثابت، وضغط بسقف زمني.
// أي فشل متوقع (مثل إغلاق بلا جلسة) لا يغيّر الحالة، ويُتجاهل في التشغيل العشوائي.

// ensureOpenSession يفتح جلسة إن لم تكن مفتوحة، ويتجاهل خطأ «مفتوحة مسبقاً».
func ensureOpenSession(sess *CashSessionService) {
	_, _ = sess.Start("اختبار")
}

// checkCashInvariants يتحقق من اتساق الصندوق بعد أي عملية:
// لا مصروف سالب، ولا رصيد زبون سالب، وإغلاق كل جلسة يطابق مجموع مصروفاتها الفعلي.
func checkCashInvariants(t *testing.T, m *db.Manager, step string) {
	t.Helper()
	d := m.DB()
	var n int
	if err := d.QueryRow(`SELECT COUNT(*) FROM cash_expenses WHERE amount_minor < 0`).Scan(&n); err != nil {
		t.Fatalf("%s: %v", step, err)
	}
	if n != 0 {
		t.Fatalf("%s: يوجد %d مصروف بقيمة سالبة", step, n)
	}
	if err := d.QueryRow(`SELECT COUNT(*) FROM cash_customer_balances WHERE remaining_minor < 0`).Scan(&n); err != nil {
		t.Fatalf("%s: %v", step, err)
	}
	if n != 0 {
		t.Fatalf("%s: يوجد %d رصيد زبون سالب", step, n)
	}
	// الإغلاق المحفوظ يبقى تاريخياً: إن صُحّح مصروف بعد إغلاق جلسته يُعلَّم الإغلاق قديماً عند العرض،
	// فلا يُقارن هنا (التحقق يشمل الجلسات التي لم تُصحَّح مصروفاتها بعد الإغلاق)
	rows, err := d.Query(`SELECT cl.session_id, cl.expenses_minor,
		COALESCE((SELECT SUM(e.amount_minor) FROM cash_expenses e WHERE e.session_id = cl.session_id), 0)
		FROM cash_closings cl
		WHERE NOT EXISTS (SELECT 1 FROM cash_corrections c WHERE c.session_id = cl.session_id AND c.entity = 'expense')`)
	if err != nil {
		t.Fatalf("%s: %v", step, err)
	}
	defer rows.Close()
	for rows.Next() {
		var sid, stored, live int64
		if err := rows.Scan(&sid, &stored, &live); err != nil {
			t.Fatalf("%s: %v", step, err)
		}
		if stored != live {
			t.Fatalf("%s: إغلاق الجلسة %d يحفظ مصروفات %d بينما مجموعها الفعلي %d", step, sid, stored, live)
		}
	}
}

// openExpenseID يعيد معرّف مصروف في جلسة مفتوحة، أو صفراً إن لم يوجد.
func openExpenseID(t *testing.T, m *db.Manager, rng *rand.Rand) int64 {
	t.Helper()
	var n int
	if err := m.DB().QueryRow(`SELECT COUNT(*) FROM cash_expenses e JOIN cash_sessions s ON s.id = e.session_id
		WHERE s.closed_at IS NULL`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n == 0 {
		return 0
	}
	var id int64
	if err := m.DB().QueryRow(`SELECT e.id FROM cash_expenses e JOIN cash_sessions s ON s.id = e.session_id
		WHERE s.closed_at IS NULL ORDER BY e.id LIMIT 1 OFFSET ?`, rng.Intn(n)).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

// ---------- حالات حدّية محددة ----------

func TestCashRejectsNegativeAndEmptyExpense(t *testing.T) {
	m := newTestManager(t)
	sess := NewCashSessionService(m)
	exp := NewCashExpenseService(m)
	ensureOpenSession(sess)
	if _, err := exp.Add(ExpenseInput{Amount: "-5", Purpose: "سالب"}); err == nil {
		t.Fatal("مصروف سالب يجب أن يُرفض")
	}
	if _, err := exp.Add(ExpenseInput{Amount: "5", Purpose: "   "}); err == nil {
		t.Fatal("مصروف بلا غرض يجب أن يُرفض")
	}
	checkCashInvariants(t, m, "بعد الرفض")
}

// الإغلاق بلا جلسة مفتوحة يُرفض، ولا يُنشأ أي إغلاق أو جلسة
func TestCashCloseWithoutOpenSessionIsRefused(t *testing.T) {
	m := newTestManager(t)
	sess := NewCashSessionService(m)
	ensureOpenSession(sess)
	if _, err := sess.Close(CloseInput{Paper: "0", Counted: "0"}); err != nil {
		t.Fatalf("الإغلاق الأول يجب أن ينجح: %v", err)
	}
	var sessionsBefore, closingsBefore int64
	m.DB().QueryRow(`SELECT COUNT(*) FROM cash_sessions`).Scan(&sessionsBefore)
	m.DB().QueryRow(`SELECT COUNT(*) FROM cash_closings`).Scan(&closingsBefore)
	if _, err := sess.Close(CloseInput{Paper: "0", Counted: "0"}); err == nil {
		t.Fatal("إغلاق بلا جلسة مفتوحة يجب أن يُرفض")
	}
	var sessionsAfter, closingsAfter int64
	m.DB().QueryRow(`SELECT COUNT(*) FROM cash_sessions`).Scan(&sessionsAfter)
	m.DB().QueryRow(`SELECT COUNT(*) FROM cash_closings`).Scan(&closingsAfter)
	if sessionsAfter != sessionsBefore || closingsAfter != closingsBefore {
		t.Fatalf("الرفض أنشأ سجلاً: جلسات %d→%d وإغلاقات %d→%d", sessionsBefore, sessionsAfter, closingsBefore, closingsAfter)
	}
	checkCashInvariants(t, m, "بعد محاولة الإغلاق")
}

func TestCashShortageRequiresReason(t *testing.T) {
	m := newTestManager(t)
	sess := NewCashSessionService(m)
	exp := NewCashExpenseService(m)
	ensureOpenSession(sess)
	if _, err := exp.Add(ExpenseInput{Amount: "100", Purpose: "مصروف"}); err != nil {
		t.Fatal(err)
	}
	// الكشف الورقي 1000 والمبلغ الفعلي 0: عجز حقيقي، ويجب أن يُرفض بلا سبب
	if _, err := sess.Close(CloseInput{Paper: "1000", Counted: "0"}); err == nil {
		t.Fatal("إغلاق بعجز بلا سبب يجب أن يُرفض")
	}
	checkCashInvariants(t, m, "بعد رفض العجز")
}

// ---------- ثوابت تحت تشغيل عشوائي بجذر ثابت ----------

func TestCashRandomOperationsKeepInvariants(t *testing.T) {
	m := newTestManager(t)
	sess := NewCashSessionService(m)
	exp := NewCashExpenseService(m)
	rng := rand.New(rand.NewSource(20260102))
	const ops = 400
	success := 0
	for i := 0; i < ops; i++ {
		ensureOpenSession(sess)
		var err error
		switch rng.Intn(10) {
		case 0, 1, 2, 3, 4:
			_, err = exp.Add(ExpenseInput{Amount: fmt.Sprint(1 + rng.Intn(500)), Purpose: "عملية عشوائية"})
		case 5, 6:
			if id := openExpenseID(t, m, rng); id > 0 {
				_, err = exp.Correct(CorrectExpenseInput{ID: id, Amount: fmt.Sprint(1 + rng.Intn(500)),
					Purpose: "عملية عشوائية", Reason: "تصحيح عشوائي"})
			}
		case 7:
			_, err = exp.Add(ExpenseInput{Amount: "0", Purpose: "ملغى"})
		default:
			// إغلاق بالمبلغ الفعلي = المتوقع نفسه، فلا يحتاج سبب عجز
			_, err = sess.Close(CloseInput{Paper: "0", Counted: "0", ShortageReason: "اختبار"})
		}
		if err == nil {
			success++
		}
		checkCashInvariants(t, m, fmt.Sprintf("العملية رقم %d", i))
	}
	if success < ops/4 {
		t.Fatalf("نجحت %d عملية فقط من %d، والتشغيل لا يختبر شيئاً كافياً", success, ops)
	}
}

// ---------- ضغط متوسط مع سقف زمني ----------

func TestCashStressManyExpensesWithinTimeBudget(t *testing.T) {
	m := newTestManager(t)
	sess := NewCashSessionService(m)
	exp := NewCashExpenseService(m)
	ensureOpenSession(sess)
	rng := rand.New(rand.NewSource(11))
	const ops = 1500
	start := time.Now()
	for i := 0; i < ops; i++ {
		if _, err := exp.Add(ExpenseInput{Amount: fmt.Sprint(1 + rng.Intn(200)), Purpose: "ضغط"}); err != nil {
			t.Fatalf("مصروف رقم %d فشل: %v", i, err)
		}
		if i%300 == 299 {
			checkCashInvariants(t, m, fmt.Sprintf("بعد %d مصروف", i+1))
		}
	}
	if _, err := sess.Close(CloseInput{Paper: "0", Counted: "0", ShortageReason: "ضغط"}); err != nil {
		t.Fatalf("إغلاق بعد الضغط فشل: %v", err)
	}
	checkCashInvariants(t, m, "بعد إغلاق الضغط")
	if el := time.Since(start); el > 120*time.Second {
		t.Fatalf("الضغط أخذ %s وهو يتجاوز السقف 120 ثانية", el)
	}
}
