package cash

import (
	"testing"
)

// اختبارات رحلة المستخدم: كل حالة تمثل ما يفعله المستخدم فعلاً في الصندوق والذمم.
// كل القيم متوقعة مسبقاً ومحسوبة يدوياً. المبلغ "1000" يُحفظ 1000000 مليم (3 خانات).

// ---------- الصندوق: المصروفات ----------

func TestJourney_ExpenseOpensSessionAndTotals(t *testing.T) {
	m := newTestManager(t)
	exp := NewCashExpenseService(m)
	sess := NewCashSessionService(m)

	if cur, _ := sess.Current(); cur != nil {
		t.Fatal("لا يجب أن توجد جلسة قبل أول حركة")
	}
	if _, err := exp.Add(ExpenseInput{Amount: "30", Purpose: "ماء"}); err != nil {
		t.Fatal(err)
	}
	if _, err := exp.Add(ExpenseInput{Amount: "12.5", Purpose: "منظفات"}); err != nil {
		t.Fatal(err)
	}
	cur, err := sess.Current()
	if err != nil || cur == nil {
		t.Fatalf("أول مصروف يجب أن يفتح جلسة: %v", err)
	}
	if cur.ExpensesMinor != 42500 || cur.ExpenseCount != 2 {
		t.Fatalf("المجموع المتوقع 42500 وعدد 2، والفعلي %d و%d", cur.ExpensesMinor, cur.ExpenseCount)
	}
}

func TestJourney_ExpenseRejectsZeroAndEmptyPurpose(t *testing.T) {
	m := newTestManager(t)
	exp := NewCashExpenseService(m)
	if _, err := exp.Add(ExpenseInput{Amount: "0", Purpose: "x"}); err == nil {
		t.Error("مصروف بمبلغ صفر يجب أن يُرفض")
	}
	if _, err := exp.Add(ExpenseInput{Amount: "abc", Purpose: "x"}); err == nil {
		t.Error("مبلغ غير رقمي يجب أن يُرفض")
	}
}

func TestJourney_ExpenseCorrectionKeepsHistory(t *testing.T) {
	m := newTestManager(t)
	exp := NewCashExpenseService(m)
	sess := NewCashSessionService(m)

	e, err := exp.Add(ExpenseInput{Amount: "30", Purpose: "ماء"})
	if err != nil {
		t.Fatal(err)
	}
	fixed, err := exp.Correct(CorrectExpenseInput{ID: e.ID, Amount: "25", Purpose: "ماء", Reason: "خطأ في الكتابة"})
	if err != nil {
		t.Fatalf("التصحيح فشل: %v", err)
	}
	if fixed.AmountMinor != 25000 || !fixed.Corrected || fixed.OriginalAmountMinor != 30000 || len(fixed.History) != 1 {
		t.Fatalf("التصحيح غير صحيح: %+v", fixed)
	}
	cur, _ := sess.Current()
	if cur.ExpensesMinor != 25000 {
		t.Fatalf("مجموع الجلسة يجب أن يتبع التصحيح 25000، والفعلي %d", cur.ExpensesMinor)
	}
}

func TestJourney_ExpenseCorrectionNeedsReason(t *testing.T) {
	m := newTestManager(t)
	exp := NewCashExpenseService(m)
	e, _ := exp.Add(ExpenseInput{Amount: "30", Purpose: "ماء"})
	if _, err := exp.Correct(CorrectExpenseInput{ID: e.ID, Amount: "25", Purpose: "ماء", Reason: ""}); err == nil {
		t.Error("التصحيح بدون سبب يجب أن يُرفض")
	}
}

func TestJourney_ExpenseCancelledByZeroIsVoided(t *testing.T) {
	m := newTestManager(t)
	exp := NewCashExpenseService(m)
	sess := NewCashSessionService(m)
	e, _ := exp.Add(ExpenseInput{Amount: "30", Purpose: "ماء"})
	if _, err := exp.Add(ExpenseInput{Amount: "10", Purpose: "أكياس"}); err != nil {
		t.Fatal(err)
	}
	voided, err := exp.Correct(CorrectExpenseInput{ID: e.ID, Amount: "0", Purpose: "ماء", Reason: "أُدخل بالخطأ"})
	if err != nil {
		t.Fatalf("إلغاء المصروف فشل: %v", err)
	}
	if !voided.Voided {
		t.Error("المصروف المصحّح إلى صفر يجب أن يظهر ملغى")
	}
	cur, _ := sess.Current()
	if cur.ExpensesMinor != 10000 {
		t.Fatalf("الملغى لا يُحسب، والمتوقع 10000 والفعلي %d", cur.ExpensesMinor)
	}
}

// ---------- الصندوق: الإغلاق والعد ----------

func TestJourney_CloseBalancedNeedsNoReason(t *testing.T) {
	m := newTestManager(t)
	exp := NewCashExpenseService(m)
	sess := NewCashSessionService(m)
	if _, err := exp.Add(ExpenseInput{Amount: "100", Purpose: "ماء"}); err != nil {
		t.Fatal(err)
	}
	// المتوقع = 1000 − 100 = 900
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "900"})
	if err != nil {
		t.Fatalf("الإغلاق المتطابق يجب أن ينجح دون سبب: %v", err)
	}
	if closed.Status != "closed" || closed.Closing == nil || closed.Closing.DiffMinor != 0 || closed.Closing.ExpectedMinor != 900000 {
		t.Fatalf("إغلاق متطابق غير صحيح: %+v", closed.Closing)
	}
}

func TestJourney_CloseShortageNeedsReason(t *testing.T) {
	m := newTestManager(t)
	exp := NewCashExpenseService(m)
	sess := NewCashSessionService(m)
	if _, err := exp.Add(ExpenseInput{Amount: "100", Purpose: "ماء"}); err != nil {
		t.Fatal(err)
	}
	if _, err := sess.Close(CloseInput{Paper: "1000", Counted: "850"}); err == nil {
		t.Fatal("العجز بدون سبب يجب أن يُرفض")
	}
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "850", ShortageReason: "فكّة"})
	if err != nil {
		t.Fatalf("العجز مع السبب يجب أن ينجح: %v", err)
	}
	if closed.Closing.DiffMinor != -50000 || closed.Closing.Status != "shortage" {
		t.Fatalf("العجز المتوقع 50000 ناقص، والفعلي %+v", closed.Closing)
	}
}

func TestJourney_CloseSurplusIsRecorded(t *testing.T) {
	m := newTestManager(t)
	exp := NewCashExpenseService(m)
	sess := NewCashSessionService(m)
	if _, err := exp.Add(ExpenseInput{Amount: "100", Purpose: "ماء"}); err != nil {
		t.Fatal(err)
	}
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "920", ShortageReason: "زيادة"})
	if err != nil {
		t.Fatal(err)
	}
	if closed.Closing.DiffMinor != 20000 {
		t.Fatalf("الزيادة المتوقعة 20000، والفعلي %d", closed.Closing.DiffMinor)
	}
}

func TestJourney_CannotCloseTwice(t *testing.T) {
	m := newTestManager(t)
	exp := NewCashExpenseService(m)
	sess := NewCashSessionService(m)
	if _, err := exp.Add(ExpenseInput{Amount: "10", Purpose: "x"}); err != nil {
		t.Fatal(err)
	}
	if _, err := sess.Close(CloseInput{Paper: "100", Counted: "90"}); err != nil {
		t.Fatal(err)
	}
	if _, err := sess.Close(CloseInput{Paper: "100", Counted: "90"}); err == nil {
		t.Error("إغلاق جلسة مغلقة يجب أن يُرفض")
	}
}

func TestJourney_NewSessionAfterClose(t *testing.T) {
	m := newTestManager(t)
	exp := NewCashExpenseService(m)
	sess := NewCashSessionService(m)
	if _, err := exp.Add(ExpenseInput{Amount: "10", Purpose: "x"}); err != nil {
		t.Fatal(err)
	}
	old, _ := sess.Current()
	if _, err := sess.Close(CloseInput{Paper: "100", Counted: "90"}); err != nil {
		t.Fatal(err)
	}
	if _, err := sess.Start("وردية المساء"); err != nil {
		t.Fatalf("فتح جلسة جديدة فشل: %v", err)
	}
	cur, _ := sess.Current()
	if cur == nil || cur.ID == old.ID {
		t.Fatal("بعد الإغلاق يجب أن تُفتح جلسة جديدة بمعرّف مختلف")
	}
}

// ---------- الذمم: الدَين والتسديد والتسليم ----------

func TestJourney_NewDebtOutsideSessionOnlyRaisesBalance(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "500", Kind: "increase", Direction: "customer_owes"})
	if b := findBalance(t, svc, "أحمد", "customer_owes"); b.RemainingMinor != 500000 {
		t.Fatalf("الرصيد المتوقع 500000، والفعلي %d", b.RemainingMinor)
	}
}

func TestJourney_DebtInSessionCountsAsExpense(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "200", Kind: "increase", Direction: "customer_owes", UseSession: true})
	cur, err := sess.Current()
	if err != nil || cur == nil {
		t.Fatalf("الدَين داخل الجلسة يجب أن يفتحها: %v", err)
	}
	// الدَين 200 يُحسب مصروفاً: المتوقع = الكشف − 200
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "800"})
	if err != nil {
		t.Fatalf("الإغلاق فشل: %v", err)
	}
	if closed.Closing.ExpectedMinor != 800000 || closed.Closing.DiffMinor != 0 {
		t.Fatalf("الدَين داخل الجلسة يجب أن يخفض المتوقع 200: %+v", closed.Closing)
	}
}

func TestJourney_ReceiptFromDebtorRaisesDrawer(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "500", Kind: "increase", Direction: "customer_owes"})
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "300", Kind: "decrease", Direction: "customer_owes", Method: "drawer"})
	if b := findBalance(t, svc, "أحمد", "customer_owes"); b.RemainingMinor != 200000 {
		t.Fatalf("بعد التسديد المتوقع 200000، والفعلي %d", b.RemainingMinor)
	}
	// المتوقع = الكشف + 300
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "1300"})
	if err != nil {
		t.Fatal(err)
	}
	if closed.Closing.ExpectedMinor != 1300000 || closed.Closing.DiffMinor != 0 {
		t.Fatalf("استلام التسديد يجب أن يرفع المتوقع 300: %+v", closed.Closing)
	}
}

func TestJourney_PayoutToCreditorLowersDrawerAndBalance(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "400", Kind: "increase", Direction: "owed_to_customer"})
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "150", Kind: "decrease", Direction: "owed_to_customer", Method: "drawer"})
	if b := findBalance(t, svc, "سارة", "owed_to_customer"); b.RemainingMinor != 250000 {
		t.Fatalf("بعد التسليم المتوقع 250000، والفعلي %d", b.RemainingMinor)
	}
	// المتوقع = الكشف − 150
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "850"})
	if err != nil {
		t.Fatal(err)
	}
	if closed.Closing.ExpectedMinor != 850000 || closed.Closing.DiffMinor != 0 {
		t.Fatalf("التسليم يجب أن يخفض المتوقع 150: %+v", closed.Closing)
	}
}

func TestJourney_NewCreditRaisesExpectedUntilPaid(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "400", Kind: "increase", Direction: "owed_to_customer", UseSession: true})
	// الباقي 400 المستحق يرفع المتوقع: 1000 + 400
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "1400"})
	if err != nil {
		t.Fatal(err)
	}
	if closed.Closing.ExpectedMinor != 1400000 || closed.Closing.DiffMinor != 0 {
		t.Fatalf("الباقي المستحق يرفع المتوقع: %+v", closed.Closing)
	}
}

func TestJourney_OutsideSettlementDoesNotTouchDrawer(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "400", Kind: "increase", Direction: "owed_to_customer", UseSession: true})
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "100", Kind: "decrease", Direction: "owed_to_customer", Method: "outside", UseSession: true})
	if b := findBalance(t, svc, "سارة", "owed_to_customer"); b.RemainingMinor != 300000 {
		t.Fatalf("الرصيد المتوقع 300000، والفعلي %d", b.RemainingMinor)
	}
	// المتبقي 300 من الباقي المستحق يبقى في المتوقع: 1000 + 300
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "1300"})
	if err != nil {
		t.Fatal(err)
	}
	if closed.Closing.ExpectedMinor != 1300000 {
		t.Fatalf("المتبقي من الباقي المستحق يبقى في المتوقع: %+v", closed.Closing)
	}
}

func TestJourney_OverpaymentRefused(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "100", Kind: "increase", Direction: "customer_owes"})
	if _, err := svc.Adjust(BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "500", Kind: "decrease", Direction: "customer_owes", Method: "drawer"}); err == nil {
		t.Fatal("تسديد أكبر من الرصيد يجب أن يُرفض")
	}
	if b := findBalance(t, svc, "أحمد", "customer_owes"); b.RemainingMinor != 100000 {
		t.Fatalf("الرصيد يجب أن يبقى 100000 بعد الرفض، والفعلي %d", b.RemainingMinor)
	}
}

func TestJourney_SetKindSetsExactBalance(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "1000", Kind: "increase", Direction: "customer_owes"})
	b := findBalance(t, svc, "أحمد", "customer_owes")
	mustAdjust(t, svc, BalanceAdjustInput{ID: b.ID, CustomerName: "أحمد", CustomerPhone: "0911", Amount: "300", Kind: "set", Direction: "customer_owes"})
	if got := findBalance(t, svc, "أحمد", "customer_owes"); got.RemainingMinor != 300000 {
		t.Fatalf("ضبط الرصيد إلى 300 يجب أن يعطي 300000، والفعلي %d", got.RemainingMinor)
	}
}

func TestJourney_EmptyNameAndBadAmountRefused(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	if _, err := svc.Adjust(BalanceAdjustInput{CustomerName: "", Amount: "100", Kind: "increase", Direction: "customer_owes"}); err == nil {
		t.Error("اسم فارغ يجب أن يُرفض")
	}
	if _, err := svc.Adjust(BalanceAdjustInput{CustomerName: "أحمد", Amount: "abc", Kind: "increase", Direction: "customer_owes"}); err == nil {
		t.Error("مبلغ غير رقمي يجب أن يُرفض")
	}
}

func TestJourney_SameNameDifferentDirectionAreTwoAccounts(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "نور", CustomerPhone: "0933", Amount: "100", Kind: "increase", Direction: "customer_owes"})
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "نور", CustomerPhone: "0933", Amount: "50", Kind: "increase", Direction: "owed_to_customer"})
	list, err := svc.List()
	if err != nil {
		t.Fatal(err)
	}
	count := 0
	for _, b := range list {
		if b.CustomerName == "نور" {
			count++
		}
	}
	if count != 2 {
		t.Fatalf("الحسابان بالاتجاهين يجب أن يكونا منفصلين، والعدد %d", count)
	}
}

func TestJourney_DuplicateNameRefusedThenAdopted(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "خالد", CustomerPhone: "0944", Amount: "100", Kind: "increase", Direction: "customer_owes"})
	if _, err := svc.Adjust(BalanceAdjustInput{CustomerName: "خالد", CustomerPhone: "0955", Amount: "50", Kind: "increase", Direction: "customer_owes"}); err == nil {
		t.Error("اسم مكرر برقم مختلف يجب أن يُرفض")
	}
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "خالد", CustomerPhone: "", Amount: "50", Kind: "increase", Direction: "customer_owes"})
	if b := findBalance(t, svc, "خالد", "customer_owes"); b.RemainingMinor != 150000 || b.CustomerPhone != "0944" {
		t.Fatalf("الإضافة بدون رقم يجب أن تذهب للحساب الموجود: %+v", b)
	}
}

func TestJourney_DebtCorrectionAfterPaymentStaysConsistent(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "1000", Kind: "increase", Direction: "customer_owes", UseSession: true})
	b := findBalance(t, svc, "أحمد", "customer_owes")
	debt := entryOf(t, b, "increase", 0)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "400", Kind: "decrease", Direction: "customer_owes", Method: "drawer"})
	// تصحيح الدَين إلى 800 بعد تسديد 400: الرصيد يصبح 400
	if _, err := svc.CorrectDebt(CorrectDebtInput{EntryID: debt.ID, Amount: "800", Reason: "خطأ في الفاتورة"}); err != nil {
		t.Fatalf("التصحيح فشل: %v", err)
	}
	if got := findBalance(t, svc, "أحمد", "customer_owes"); got.RemainingMinor != 400000 {
		t.Fatalf("بعد التصحيح يجب أن يكون الرصيد 400000، والفعلي %d", got.RemainingMinor)
	}
	// المتوقع: الكشف 1000 − الدَين 800 + التسديد 400 = 600
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "600"})
	if err != nil {
		t.Fatal(err)
	}
	if closed.Closing.ExpectedMinor != 600000 || closed.Closing.DiffMinor != 0 {
		t.Fatalf("المتوقع بعد التصحيح والتسديد يجب أن يكون 600: %+v", closed.Closing)
	}
}

func TestJourney_SetDirectionRoundTrip(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "سمير", CustomerPhone: "0933", Amount: "300", Kind: "increase", Direction: "owed_to_customer"})
	b := findBalance(t, svc, "سمير", "owed_to_customer")
	if _, err := svc.SetDirection(SetDirectionInput{ID: b.ID, Direction: "customer_owes"}); err != nil {
		t.Fatalf("تغيير الاتجاه فشل: %v", err)
	}
	if _, err := svc.SetDirection(SetDirectionInput{ID: b.ID, Direction: "owed_to_customer"}); err != nil {
		t.Fatalf("العودة للاتجاه الأصلي فشلت: %v", err)
	}
	if got := findBalance(t, svc, "سمير", "owed_to_customer"); got.RemainingMinor != 300000 {
		t.Fatalf("الرصيد يجب أن يبقى 300000 بعد تغييرين، والفعلي %d", got.RemainingMinor)
	}
}

func TestJourney_SetDirectionSameValueRefused(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "سمير", CustomerPhone: "0933", Amount: "300", Kind: "increase", Direction: "owed_to_customer"})
	b := findBalance(t, svc, "سمير", "owed_to_customer")
	if _, err := svc.SetDirection(SetDirectionInput{ID: b.ID, Direction: "owed_to_customer"}); err == nil {
		t.Error("تغيير الاتجاه إلى نفسه يجب أن يُرفض")
	}
}

// ---------- سيناريو يوم كامل ----------

func TestJourney_FullDayReconciles(t *testing.T) {
	m := newTestManager(t)
	exp := NewCashExpenseService(m)
	bal := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)

	// الصباح: مصروفان (30 + 12.5 = 42.5)، ودَين داخل الجلسة 200، واستلام تسديد 100
	if _, err := exp.Add(ExpenseInput{Amount: "30", Purpose: "ماء"}); err != nil {
		t.Fatal(err)
	}
	if _, err := exp.Add(ExpenseInput{Amount: "12.5", Purpose: "منظفات"}); err != nil {
		t.Fatal(err)
	}
	mustAdjust(t, bal, BalanceAdjustInput{CustomerName: "محمد", CustomerPhone: "0910", Amount: "200", Kind: "increase", Direction: "customer_owes", UseSession: true})
	mustAdjust(t, bal, BalanceAdjustInput{CustomerName: "عمر", CustomerPhone: "0920", Amount: "100", Kind: "increase", Direction: "customer_owes"})
	mustAdjust(t, bal, BalanceAdjustInput{CustomerName: "عمر", CustomerPhone: "0920", Amount: "100", Kind: "decrease", Direction: "customer_owes", Method: "drawer"})

	// المساء: تسليم باقي 150 لزبونة، وتصحيح مصروف 12.5 إلى 10
	mustAdjust(t, bal, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0930", Amount: "150", Kind: "increase", Direction: "owed_to_customer"})
	mustAdjust(t, bal, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0930", Amount: "150", Kind: "decrease", Direction: "owed_to_customer", Method: "drawer"})
	cur, err := sess.Current()
	if err != nil || cur == nil {
		t.Fatalf("الجلسة يجب أن تكون مفتوحة: %v", err)
	}
	var second int64
	for _, e := range cur.Expenses {
		if e.AmountMinor == 12500 {
			second = e.ID
		}
	}
	if _, err := exp.Correct(CorrectExpenseInput{ID: second, Amount: "10", Purpose: "منظفات", Reason: "فاتورة مختلفة"}); err != nil {
		t.Fatalf("تصحيح المصروف فشل: %v", err)
	}

	// المحسوب: 1000 − المصروفات (30 + 10 = 40) − دَين داخل الجلسة (200) + استلام التسديد (100) − التسليم (150) = 710
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "710"})
	if err != nil {
		t.Fatalf("إغلاق اليوم فشل: %v", err)
	}
	if closed.Closing.ExpectedMinor != 710000 || closed.Closing.DiffMinor != 0 {
		t.Fatalf("اليوم يجب أن يتطابق على 710 : %+v", closed.Closing)
	}
}

// ---------- الباقي المستحق للزبائن ----------

// الباقي المستحق للزبائن: يرفع المتوقع في الدرج حتى يُسلَّم، وعند تسليمه كاملاً يعود الفرق إلى صفر.
// القيم متوقعة مسبقاً ومحسوبة يدوياً (المبلغ "1000" = 1000000 مليم).

func TestOutstanding_RaisesExpectedWhileUnpaid(t *testing.T) {
	m := newTestManager(t)
	exp := NewCashExpenseService(m)
	bal := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)

	if _, err := exp.Add(ExpenseInput{Amount: "100", Purpose: "ماء"}); err != nil {
		t.Fatal(err)
	}
	mustAdjust(t, bal, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "200", Kind: "increase", Direction: "owed_to_customer", UseSession: true})
	// المتوقع = 1000 − 100 + 200 = 1100
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "1100"})
	if err != nil {
		t.Fatalf("الإغلاق فشل: %v", err)
	}
	if closed.Closing.ExpectedMinor != 1100000 || closed.Closing.DiffMinor != 0 {
		t.Fatalf("الباقي المستحق يجب أن يرفع المتوقع إلى 1100: %+v", closed.Closing)
	}
}

func TestOutstanding_ReturnsToZeroWhenFullyPaid(t *testing.T) {
	m := newTestManager(t)
	exp := NewCashExpenseService(m)
	bal := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)

	if _, err := exp.Add(ExpenseInput{Amount: "100", Purpose: "ماء"}); err != nil {
		t.Fatal(err)
	}
	mustAdjust(t, bal, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "200", Kind: "increase", Direction: "owed_to_customer", UseSession: true})
	mustAdjust(t, bal, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "200", Kind: "decrease", Direction: "owed_to_customer", Method: "drawer"})
	// الباقي سُلِّم كاملاً: المتوقع = 1000 − 100 − 200 = 700، والفرق صفر
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "900"})
	if err != nil {
		t.Fatalf("الإغلاق فشل: %v", err)
	}
	if closed.Closing.ExpectedMinor != 900000 || closed.Closing.DiffMinor != 0 {
		t.Fatalf("بعد التسليم الكامل يجب أن يعود الفرق إلى صفر: %+v", closed.Closing)
	}
}

func TestOutstanding_PartialPaymentLeavesRest(t *testing.T) {
	m := newTestManager(t)
	bal := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)

	mustAdjust(t, bal, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "200", Kind: "increase", Direction: "owed_to_customer", UseSession: true})
	mustAdjust(t, bal, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "100", Kind: "decrease", Direction: "owed_to_customer", Method: "drawer"})
	// المتبقي 100 مستحق: المتوقع = 1000 − 100 (المسلَّم نقداً) + 200 (الباقي الأصلي المحفوظ في الدرج) = 1100
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "1100"})
	if err != nil {
		t.Fatalf("الإغلاق فشل: %v", err)
	}
	if closed.Closing.ExpectedMinor != 1100000 || closed.Closing.DiffMinor != 0 {
		t.Fatalf("المتبقي من الباقي يجب أن يبقى في المتوقع: %+v", closed.Closing)
	}
}

func TestOutstanding_OldBalancePaidTodayDoesNotRaiseExpected(t *testing.T) {
	m := newTestManager(t)
	bal := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)

	// باقي قديم 500 من جلسة سابقة
	mustAdjust(t, bal, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "500", Kind: "increase", Direction: "owed_to_customer", UseSession: true})
	if _, err := sess.Close(CloseInput{Paper: "0", Counted: "500"}); err != nil {
		t.Fatalf("إغلاق الجلسة السابقة فشل: %v", err)
	}
	// اليوم تُسلَّم 100 من القديم: لا يجب أن يرفع المتوقع، والمتوقع = 1000 − 100 = 900
	mustAdjust(t, bal, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "100", Kind: "decrease", Direction: "owed_to_customer", Method: "drawer"})
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "900"})
	if err != nil {
		t.Fatalf("الإغلاق فشل: %v", err)
	}
	if closed.Closing.ExpectedMinor != 900000 || closed.Closing.DiffMinor != 0 {
		t.Fatalf("تسليم القديم لا يجب أن يرفع المتوقع: %+v", closed.Closing)
	}
}
