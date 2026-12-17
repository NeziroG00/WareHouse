package cash

import "testing"

// تغيير اسم الحساب: الرصيد والحركات يبقيان كما هما، ولا يتكرر الاسم.
// القيم متوقعة مسبقاً ومحسوبة يدوياً (المبلغ "1000" = 1000000 مليم).

func TestRename_KeepsBalanceAndEntries(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "1000", Kind: "increase", Direction: "customer_owes"})
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "300", Kind: "decrease", Direction: "customer_owes", Method: "drawer"})
	before := findBalance(t, svc, "أحمد", "customer_owes")

	r, err := svc.RenameAccount(RenameAccountInput{ID: before.ID, Name: "أحمد علي"})
	if err != nil {
		t.Fatalf("التغيير فشل: %v", err)
	}
	if r.CustomerName != "أحمد علي" || r.RemainingMinor != 700000 || len(r.Entries) != len(before.Entries) {
		t.Fatalf("يجب أن يتغير الاسم فقط: الرصيد 700000 والحركات %d، والفعلي %+v", len(before.Entries), r)
	}
	if got := findBalance(t, svc, "أحمد علي", "customer_owes"); got.ID != before.ID {
		t.Fatal("المعرّف يجب أن يبقى كما هو")
	}
}

func TestRename_RefusesNameUsedByAnotherAccount(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "100", Kind: "increase", Direction: "customer_owes"})
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "100", Kind: "increase", Direction: "customer_owes"})
	sara := findBalance(t, svc, "سارة", "customer_owes")
	if _, err := svc.RenameAccount(RenameAccountInput{ID: sara.ID, Name: "أحمد"}); err == nil {
		t.Fatal("الاسم المستخدم لحساب آخر يجب أن يُرفض")
	}
}

func TestRename_RefusesEmptyAndUnknown(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "100", Kind: "increase", Direction: "customer_owes"})
	acc := findBalance(t, svc, "أحمد", "customer_owes")
	if _, err := svc.RenameAccount(RenameAccountInput{ID: acc.ID, Name: "   "}); err == nil {
		t.Error("الاسم الفارغ يجب أن يُرفض")
	}
	if _, err := svc.RenameAccount(RenameAccountInput{ID: 999999, Name: "جديد"}); err == nil {
		t.Error("حساب غير موجود يجب أن يُرفض")
	}
}

func TestRename_CaseOnlyChangeOnSameAccountAllowed(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "ali", CustomerPhone: "0911", Amount: "100", Kind: "increase", Direction: "customer_owes"})
	acc := findBalance(t, svc, "ali", "customer_owes")
	if _, err := svc.RenameAccount(RenameAccountInput{ID: acc.ID, Name: "Ali"}); err != nil {
		t.Fatalf("تغيير حالة الأحرف للحساب نفسه يجب أن يُسمح: %v", err)
	}
}
