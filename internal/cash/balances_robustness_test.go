package cash

import (
	"fmt"
	"math/rand"
	"testing"
	"time"

	"warehouse-app/internal/db"
)

// اختبارات متانة الذمم: حالات حدّية، وثوابت تُفحص بعد كل عملية، وتشغيل عشوائي بجذر ثابت، وضغط بسقف زمني.
// الثوابت: الرصيد الحالي يساوي آخر رصيد مسجّل في القيود، ولا رصيد سالباً.

func tryBalanceAdjust(svc *CashCustomerBalanceService, in BalanceAdjustInput) error {
	_, err := svc.Adjust(in)
	return err
}

// checkBalanceInvariants يتحقق من أن كل رصيد يطابق آخر قيد مسجّل له، وأنه غير سالب.
func checkBalanceInvariants(t *testing.T, m *db.Manager, step string) {
	t.Helper()
	d := m.DB()
	rows, err := d.Query(`SELECT b.id, b.remaining_minor,
		COALESCE((SELECT e.remaining_after_minor FROM cash_customer_balance_entries e
			WHERE e.balance_id = b.id ORDER BY e.id DESC LIMIT 1), b.remaining_minor)
		FROM cash_customer_balances b`)
	if err != nil {
		t.Fatalf("%s: %v", step, err)
	}
	defer rows.Close()
	for rows.Next() {
		var id, remaining, lastEntry int64
		if err := rows.Scan(&id, &remaining, &lastEntry); err != nil {
			t.Fatalf("%s: %v", step, err)
		}
		if remaining < 0 {
			t.Fatalf("%s: رصيد الزبون %d سالب: %d", step, id, remaining)
		}
		if remaining != lastEntry {
			t.Fatalf("%s: رصيد الزبون %d = %d لكن آخر قيد يسجّل %d", step, id, remaining, lastEntry)
		}
	}
}

// ---------- حالات حدّية محددة ----------

func TestBalancesRejectDecreaseBeyondRemaining(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "زبون", CustomerPhone: "0911", Amount: "100", Kind: "increase", Method: "outside", Direction: "customer_owes"})
	if err := tryBalanceAdjust(svc, BalanceAdjustInput{CustomerName: "زبون", CustomerPhone: "0911", Amount: "101", Kind: "decrease", Method: "outside", Direction: "customer_owes"}); err == nil {
		t.Fatal("تسديد أكثر من المتبقي يجب أن يُرفض")
	}
	checkBalanceInvariants(t, m, "بعد رفض التسديد الزائد")
}

func TestBalancesDecreaseExactRemainingClosesToZero(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "زبون", CustomerPhone: "0922", Amount: "250", Kind: "increase", Method: "outside", Direction: "customer_owes"})
	if err := tryBalanceAdjust(svc, BalanceAdjustInput{CustomerName: "زبون", CustomerPhone: "0922", Amount: "250", Kind: "decrease", Method: "outside", Direction: "customer_owes"}); err != nil {
		t.Fatalf("تسديد المتبقي كاملاً يجب أن ينجح: %v", err)
	}
	b := findBalance(t, svc, "زبون", "customer_owes")
	if b.RemainingMinor != 0 {
		t.Fatalf("الرصيد بعد التسديد الكامل = %d", b.RemainingMinor)
	}
	checkBalanceInvariants(t, m, "بعد التسديد الكامل")
}

// الإضافة والتسديد بمبلغ صفر يُرفضان، ولا يتغيّر الرصيد ولا يُكتب قيد فارغ
func TestBalancesZeroAmountIsRefused(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "زبون", CustomerPhone: "0933", Amount: "70", Kind: "increase", Method: "outside", Direction: "customer_owes"})
	var before int64
	if err := m.DB().QueryRow(`SELECT COUNT(*) FROM cash_customer_balance_entries`).Scan(&before); err != nil {
		t.Fatal(err)
	}
	if err := tryBalanceAdjust(svc, BalanceAdjustInput{CustomerName: "زبون", CustomerPhone: "0933", Amount: "0", Kind: "increase", Method: "outside", Direction: "customer_owes"}); err == nil {
		t.Fatal("إضافة مبلغ صفر يجب أن تُرفض")
	}
	if err := tryBalanceAdjust(svc, BalanceAdjustInput{CustomerName: "زبون", CustomerPhone: "0933", Amount: "0", Kind: "decrease", Method: "outside", Direction: "customer_owes"}); err == nil {
		t.Fatal("تسديد مبلغ صفر يجب أن يُرفض")
	}
	if b := findBalance(t, svc, "زبون", "customer_owes"); b.RemainingMinor != 70000 {
		t.Fatalf("الرصيد تغيّر رغم الرفض: %d", b.RemainingMinor)
	}
	var after int64
	if err := m.DB().QueryRow(`SELECT COUNT(*) FROM cash_customer_balance_entries`).Scan(&after); err != nil {
		t.Fatal(err)
	}
	if after != before {
		t.Fatalf("أُنشئ قيد رغم الرفض: قبل %d بعد %d", before, after)
	}
	checkBalanceInvariants(t, m, "بعد رفض الصفر")
}

// ---------- تشغيل عشوائي بجذر ثابت ----------

func TestBalancesRandomOperationsKeepInvariants(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	rng := rand.New(rand.NewSource(20260103))
	names := []string{"أحمد", "سارة", "علي", "نور", "خالد"}
	const ops = 500
	success := 0
	for i := 0; i < ops; i++ {
		name := names[rng.Intn(len(names))]
		in := BalanceAdjustInput{
			CustomerName:  name,
			CustomerPhone: "0900",
			Amount:        fmt.Sprint(1 + rng.Intn(300)),
			Method:        "outside",
			Direction:     "customer_owes",
		}
		if rng.Intn(2) == 0 {
			in.Kind = "increase"
		} else {
			in.Kind = "decrease"
		}
		if rng.Intn(4) == 0 {
			in.Direction = "owed_to_customer"
		}
		if err := tryBalanceAdjust(svc, in); err == nil {
			success++
		}
		checkBalanceInvariants(t, m, fmt.Sprintf("العملية رقم %d", i))
	}
	if success < ops/4 {
		t.Fatalf("نجحت %d عملية من %d فقط، والتشغيل لا يختبر شيئاً كافياً", success, ops)
	}
}

// ---------- ضغط متوسط مع سقف زمني ----------

func TestBalancesStressWithinTimeBudget(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	rng := rand.New(rand.NewSource(9))
	start := time.Now()
	const ops = 800
	for i := 0; i < ops; i++ {
		name := fmt.Sprintf("زبون %d", rng.Intn(40))
		kind := "increase"
		if rng.Intn(3) == 0 {
			kind = "decrease"
		}
		_ = tryBalanceAdjust(svc, BalanceAdjustInput{CustomerName: name, CustomerPhone: "0944",
			Amount: fmt.Sprint(1 + rng.Intn(100)), Kind: kind, Method: "outside", Direction: "customer_owes"})
		if i%300 == 299 {
			checkBalanceInvariants(t, m, fmt.Sprintf("بعد %d عملية", i+1))
		}
	}
	checkBalanceInvariants(t, m, "نهاية الضغط")
	if el := time.Since(start); el > 120*time.Second {
		t.Fatalf("الضغط أخذ %s وهو يتجاوز السقف 120 ثانية", el)
	}
}
