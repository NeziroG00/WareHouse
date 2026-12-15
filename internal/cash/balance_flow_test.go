package cash

import (
	"testing"
)

// هذه الاختبارات تتحقق من قواعد الحسابات والدرج معاً: كل مبلغ هنا بالمليم،
// والمبلغ "1000" في الإدخال يساوي 1000000 في الحفظ (3 خانات عشرية).

func findBalance(t *testing.T, svc *CashCustomerBalanceService, name, direction string) CustomerBalanceDTO {
	t.Helper()
	list, err := svc.List()
	if err != nil {
		t.Fatal(err)
	}
	for _, b := range list {
		if b.CustomerName == name && b.Direction == direction {
			return b
		}
	}
	t.Fatalf("لم يُعثر على حساب %q باتجاه %q", name, direction)
	return CustomerBalanceDTO{}
}

func mustAdjust(t *testing.T, svc *CashCustomerBalanceService, in BalanceAdjustInput) *CustomerBalanceDTO {
	t.Helper()
	b, err := svc.Adjust(in)
	if err != nil {
		t.Fatalf("Adjust فشل: %v", err)
	}
	return b
}

func entryOf(t *testing.T, b CustomerBalanceDTO, kind string, nth int) CustomerBalanceEntryDTO {
	t.Helper()
	count := 0
	for _, e := range b.Entries {
		if e.Kind == kind {
			if count == nth {
				return e
			}
			count++
		}
	}
	t.Fatalf("لا توجد حركة من النوع %q رقم %d", kind, nth)
	return CustomerBalanceEntryDTO{}
}

// 1) دَين جديد على زبون: يرفع الحساب، ولا يمسّ الدرج
func TestNewDebtRaisesBalanceWithoutTouchingDrawer(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)

	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "1000", Kind: "increase", Direction: "customer_owes", UseSession: true})

	b := findBalance(t, svc, "أحمد", "customer_owes")
	if b.RemainingMinor != 1000000 {
		t.Fatalf("الرصيد يجب أن يكون 1000000 فصار %d", b.RemainingMinor)
	}
	// الدَين داخل الجلسة يُحسب كمصروف: الكشف 1000 ينتج متوقعاً 0 عند عدّ 0
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "0"})
	if err != nil {
		t.Fatalf("إغلاق الجلسة فشل: %v", err)
	}
	if c := closed.Closing; c == nil || c.ExpectedMinor != 0 || c.DiffMinor != 0 {
		t.Fatalf("الدَين داخل الجلسة يجب أن يُحسب كمصروف: %+v", closed.Closing)
	}
}

// 2) استلام تسديد من زبون مدين: يرفع الدرج ويخفض الدَين
func TestReceiptFromDebtorRaisesDrawer(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)

	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "5000", Kind: "increase", Direction: "customer_owes"})
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "1000", Kind: "decrease", Direction: "customer_owes", Method: "drawer"})

	if b := findBalance(t, svc, "أحمد", "customer_owes"); b.RemainingMinor != 4000000 {
		t.Fatalf("بعد التسديد يجب أن يبقى 4000000 فصار %d", b.RemainingMinor)
	}
	// الدرج: كان 1000 وصار 2000 بعد دخول التسديد
	closed, err := sess.Close(CloseInput{Paper: "1000", Counted: "2000"})
	if err != nil {
		t.Fatalf("إغلاق الجلسة فشل: %v", err)
	}
	if c := closed.Closing; c == nil || c.ExpectedMinor != 2000000 || c.DiffMinor != 0 {
		t.Fatalf("المتوقع يجب أن يشمل التسديد الداخل: %+v", closed.Closing)
	}
}

// 3) تسليم باقي لزبون دائن: يخفض الدرج ويخفض الباقي
func TestPayoutToCreditorLowersDrawer(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)

	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "3000", Kind: "increase", Direction: "owed_to_customer"})
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "2000", Kind: "decrease", Direction: "owed_to_customer", Method: "drawer"})

	if b := findBalance(t, svc, "سارة", "owed_to_customer"); b.RemainingMinor != 1000000 {
		t.Fatalf("بعد التسليم يجب أن يبقى 1000000 فصار %d", b.RemainingMinor)
	}
	closed, err := sess.Close(CloseInput{Paper: "5000", Counted: "3000"})
	if err != nil {
		t.Fatalf("إغلاق الجلسة فشل: %v", err)
	}
	if c := closed.Closing; c == nil || c.ExpectedMinor != 3000000 || c.DiffMinor != 0 {
		t.Fatalf("المتوقع يجب أن يخصم التسليم: %+v", closed.Closing)
	}
}

// 4) تسوية خارج الدرج: تخفض الرصيد ولا تمسّ الدرج
func TestOutsideSettlementDoesNotTouchDrawer(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)

	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "3000", Kind: "increase", Direction: "owed_to_customer", UseSession: true})
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "سارة", CustomerPhone: "0922", Amount: "1000", Kind: "decrease", Direction: "owed_to_customer", Method: "outside", UseSession: true})

	if b := findBalance(t, svc, "سارة", "owed_to_customer"); b.RemainingMinor != 2000000 {
		t.Fatalf("الرصيد يجب أن يكون 2000000 فصار %d", b.RemainingMinor)
	}
	// الباقي 3000 − التسوية 1000 = 2000 مستحق يرفع المتوقع: 100 + 2000
	closed, err := sess.Close(CloseInput{Paper: "100", Counted: "2100"})
	if err != nil {
		t.Fatalf("إغلاق الجلسة فشل: %v", err)
	}
	if c := closed.Closing; c == nil || c.ExpectedMinor != 2100000 || c.DiffMinor != 0 {
		t.Fatalf("المتبقي من الباقي المستحق يرفع المتوقع: %+v", closed.Closing)
	}
}

// 5) تصحيح دَين مرتين: الرصيد يتبع آخر مبلغ صحيح، والسجل يحفظ الأصل
func TestCorrectDebtTwiceFollowsLatestAmount(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)

	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "1000", Kind: "increase", Direction: "customer_owes"})
	b := findBalance(t, svc, "أحمد", "customer_owes")
	orig := entryOf(t, b, "increase", 0)

	if _, err := svc.CorrectDebt(CorrectDebtInput{EntryID: orig.ID, Amount: "800", Reason: "خطأ في الكتابة"}); err != nil {
		t.Fatalf("التصحيح الأول فشل: %v", err)
	}
	if _, err := svc.CorrectDebt(CorrectDebtInput{EntryID: orig.ID, Amount: "900", Reason: "تبيّن الصحيح"}); err != nil {
		t.Fatalf("التصحيح الثاني فشل: %v", err)
	}
	b = findBalance(t, svc, "أحمد", "customer_owes")
	if b.RemainingMinor != 900000 {
		t.Fatalf("بعد التصحيحين يجب أن يكون 900000 فصار %d", b.RemainingMinor)
	}
	corrections := 0
	for _, e := range b.Entries {
		if e.Kind == "correction" && e.CorrectsEntryID == orig.ID {
			corrections++
		}
	}
	if corrections != 2 {
		t.Fatalf("يجب أن تُحفظ تصحيحان مرتبطان بالأصل، وُجد %d", corrections)
	}
}

// 6) تصحيح تسديد نقدي في الاتجاهين، والدرج يتبع المبلغ الصحيح
func TestCorrectPayoutBothDirections(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)

	// دَين على زبون: استلام 1000 نقداً ثم تصحيحه إلى 700
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "5000", Kind: "increase", Direction: "customer_owes"})
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "1000", Kind: "decrease", Direction: "customer_owes", Method: "drawer"})
	b := findBalance(t, svc, "أحمد", "customer_owes")
	rec := entryOf(t, b, "decrease", 0)
	if _, err := svc.CorrectPayout(CorrectPayoutInput{EntryID: rec.ID, Amount: "700", Reason: "المبلغ الصحيح 700"}); err != nil {
		t.Fatalf("تصحيح الاستلام فشل: %v", err)
	}
	if b = findBalance(t, svc, "أحمد", "customer_owes"); b.RemainingMinor != 4300000 {
		t.Fatalf("بعد تصحيح الاستلام إلى 700 يجب أن يكون الدَين 4300000 فصار %d", b.RemainingMinor)
	}
	closed, err := sess.Close(CloseInput{Paper: "0", Counted: "700"})
	if err != nil {
		t.Fatalf("إغلاق الجلسة فشل: %v", err)
	}
	if c := closed.Closing; c == nil || c.ExpectedMinor != 700000 || c.DiffMinor != 0 {
		t.Fatalf("الدرج يجب أن يعكس 700 المصححة فقط: %+v", closed.Closing)
	}
}

// 7) تغيير الاتجاه يقلب الأثر النقدي: تسليم يصير استلاماً
func TestSetDirectionFlipsCashEffect(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)

	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "سمير", CustomerPhone: "0933", Amount: "3000", Kind: "increase", Direction: "owed_to_customer"})
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "سمير", CustomerPhone: "0933", Amount: "2000", Kind: "decrease", Direction: "owed_to_customer", Method: "drawer"})
	b := findBalance(t, svc, "سمير", "owed_to_customer")

	if _, err := svc.SetDirection(SetDirectionInput{ID: b.ID, Direction: "customer_owes"}); err != nil {
		t.Fatalf("تغيير الاتجاه فشل: %v", err)
	}
	closed, err := sess.Close(CloseInput{Paper: "0", Counted: "2000"})
	if err != nil {
		t.Fatalf("إغلاق الجلسة فشل: %v", err)
	}
	if c := closed.Closing; c == nil || c.ExpectedMinor != 2000000 || c.DiffMinor != 0 {
		t.Fatalf("بعد تغيير الاتجاه يجب أن يصبح الأثر دخولاً: %+v", closed.Closing)
	}
}

// 8) تغيير الاتجاه ممنوع إن كانت له حركات نقدية في جلسة مغلقة
func TestSetDirectionRefusedAfterClosedSession(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)

	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "سمير", CustomerPhone: "0933", Amount: "3000", Kind: "increase", Direction: "owed_to_customer"})
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "سمير", CustomerPhone: "0933", Amount: "2000", Kind: "decrease", Direction: "owed_to_customer", Method: "drawer"})
	if _, err := sess.Close(CloseInput{Paper: "5000", Counted: "3000"}); err != nil {
		t.Fatalf("إغلاق الجلسة فشل: %v", err)
	}
	b := findBalance(t, svc, "سمير", "owed_to_customer")
	if _, err := svc.SetDirection(SetDirectionInput{ID: b.ID, Direction: "customer_owes"}); err == nil {
		t.Fatal("كان يجب رفض تغيير الاتجاه لحساب له حركة نقدية في جلسة مغلقة")
	}
}

// 9) منع تكرار الاسم لزبونين مختلفين
func TestDuplicateNamesAreBlocked(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)

	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "خالد", CustomerPhone: "0944", Amount: "100", Kind: "increase", Direction: "customer_owes"})

	if _, err := svc.Adjust(BalanceAdjustInput{CustomerName: "خالد", CustomerPhone: "0955", Amount: "50", Kind: "increase", Direction: "customer_owes"}); err == nil {
		t.Fatal("كان يجب رفض اسم مكرر برقم هاتف مختلف")
	}
	// بدون رقم: يُؤخذ رقم الزبون الموجود، فيُضاف الدَين إلى حسابه نفسه
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "خالد", CustomerPhone: "", Amount: "50", Kind: "increase", Direction: "customer_owes"})
	if b := findBalance(t, svc, "خالد", "customer_owes"); b.RemainingMinor != 150000 || b.CustomerPhone != "0944" {
		t.Fatalf("يجب أن يُضاف إلى الحساب الموجود: %+v", b)
	}
}

// 10) لا يسمح بتسديد أكبر من الرصيد
func TestNoOverpaymentBeyondBalance(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)

	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "100", Kind: "increase", Direction: "customer_owes"})
	if _, err := svc.Adjust(BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "500", Kind: "decrease", Direction: "customer_owes", Method: "drawer"}); err == nil {
		t.Fatal("كان يجب رفض تسديد أكبر من الرصيد")
	}
	if b := findBalance(t, svc, "أحمد", "customer_owes"); b.RemainingMinor != 100000 {
		t.Fatalf("الرصيد يجب أن يبقى كما هو بعد الرفض، فصار %d", b.RemainingMinor)
	}
}

// 11) تصحيح دَين داخل الجلسة: يتبع المبلغ الجديد في المتوقع
func TestSessionDebtCorrectionAdjustsExpected(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)

	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "1000", Kind: "increase", Direction: "customer_owes", UseSession: true})
	b := findBalance(t, svc, "أحمد", "customer_owes")
	if _, err := svc.CorrectDebt(CorrectDebtInput{EntryID: entryOf(t, b, "increase", 0).ID, Amount: "800", Reason: "خطأ"}); err != nil {
		t.Fatalf("تصحيح الدَين فشل: %v", err)
	}
	// الدَين المصحَّح 800 يخفض المتوقع 800: الكشف 800 وعدّ 0 يعطيان فرقاً صفراً
	closed, err := sess.Close(CloseInput{Paper: "800", Counted: "0"})
	if err != nil {
		t.Fatalf("إغلاق الجلسة فشل: %v", err)
	}
	if c := closed.Closing; c == nil || c.ExpectedMinor != 0 || c.DiffMinor != 0 {
		t.Fatalf("بعد التصحيح يجب أن يتبع المتوقع المبلغ الجديد: %+v", closed.Closing)
	}
}

// دَين جديد داخل الجلسة يخفض المتوقع، ولا يظهر ضمن تسديدات الباقي (تسليم نقدي)
func TestNewDebtInSessionIsNotPayout(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	sess := NewCashSessionService(m)

	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "1000", Kind: "increase", Direction: "customer_owes", UseSession: true})

	p, err := sess.Preview(PreviewInput{Paper: "1000", Counted: "0"})
	if err != nil {
		t.Fatalf("المعاينة فشلت: %v", err)
	}
	if p.PayoutsMinor != 0 {
		t.Fatalf("الدَين الجديد يُعد تسليم باقي بالخطأ: payouts=%d", p.PayoutsMinor)
	}
	if p.DebtsMinor != 1000000 {
		t.Fatalf("الدَين الداخلي يجب أن يظهر في خانته: debts=%d", p.DebtsMinor)
	}
	if p.ExpectedMinor != 0 {
		t.Fatalf("الدَين الداخلي يجب أن يخفض المتوقع إلى 0 فصار %d", p.ExpectedMinor)
	}
}
