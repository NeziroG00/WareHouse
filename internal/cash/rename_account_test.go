package cash

import (
	"strings"
	"testing"
)

// هذه الاختبارات تغطي تغيير اسم حساب الذمم: الاسم يتغير، والرصيد والحركات
// والاتجاه والرقم تبقى كما هي، والأسماء المكررة والفارغة والطويلة تُرفض دون أي أثر.

// createAccount ينشئ حساباً بحركة خارج الدرج (لا يحتاج جلسة مفتوحة).
func createAccount(t *testing.T, svc *CashCustomerBalanceService, name, phone, direction string, amount string) CustomerBalanceDTO {
	t.Helper()
	mustAdjust(t, svc, BalanceAdjustInput{
		CustomerName:  name,
		CustomerPhone: phone,
		Amount:        amount,
		Kind:          "increase",
		Method:        "outside",
		Direction:     direction,
	})
	return findBalance(t, svc, name, direction)
}

// accountsCount يعيد عدد سجلات الحسابات مباشرة من قاعدة البيانات.
func accountsCount(t *testing.T, svc *CashCustomerBalanceService) int {
	t.Helper()
	list, err := svc.List()
	if err != nil {
		t.Fatal(err)
	}
	return len(list)
}

func entriesCount(t *testing.T, svc *CashCustomerBalanceService, id int64) int {
	t.Helper()
	list, err := svc.List()
	if err != nil {
		t.Fatal(err)
	}
	for _, b := range list {
		if b.ID == id {
			return len(b.Entries)
		}
	}
	t.Fatalf("الحساب %d غير موجود", id)
	return 0
}

// 1) التغيير يحفظ الرصيد والحركات والرقم والاتجاه والمعرّف
func TestRenameKeepsBalanceEntriesPhoneDirectionAndID(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)

	before := createAccount(t, svc, "أحمد", "0911", "customer_owes", "1000")
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "أحمد", CustomerPhone: "0911", Amount: "250", Kind: "decrease", Method: "outside", Direction: "customer_owes"})
	before = findBalance(t, svc, "أحمد", "customer_owes")

	out, err := svc.RenameAccount(RenameAccountInput{ID: before.ID, Name: "محمد"})
	if err != nil {
		t.Fatalf("التغيير يجب أن ينجح: %v", err)
	}
	if out.CustomerName != "محمد" {
		t.Fatalf("الاسم بعد التغيير = %q", out.CustomerName)
	}
	if out.ID != before.ID {
		t.Fatalf("المعرّف تغيّر من %d إلى %d", before.ID, out.ID)
	}
	if out.RemainingMinor != before.RemainingMinor {
		t.Fatalf("الرصيد تغيّر: %d إلى %d", before.RemainingMinor, out.RemainingMinor)
	}
	if out.CustomerPhone != "0911" {
		t.Fatalf("الرقم تغيّر إلى %q", out.CustomerPhone)
	}
	if out.Direction != "customer_owes" {
		t.Fatalf("الاتجاه تغيّر إلى %q", out.Direction)
	}
	if len(out.Entries) != len(before.Entries) {
		t.Fatalf("عدد الحركات تغيّر: %d إلى %d", len(before.Entries), len(out.Entries))
	}
}

// 2) الحساب باتجاه "باقي للزبون" يبقى باتجاهه بعد التغيير
func TestRenameKeepsOwedToCustomerDirection(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)

	b := createAccount(t, svc, "سارة", "0922", "owed_to_customer", "500")
	out, err := svc.RenameAccount(RenameAccountInput{ID: b.ID, Name: "سلمى"})
	if err != nil {
		t.Fatal(err)
	}
	if out.Direction != "owed_to_customer" || out.RemainingMinor != 500000 {
		t.Fatalf("الاتجاه أو الرصيد تغيّر: %q %d", out.Direction, out.RemainingMinor)
	}
}

// 3) الاسم الجديد يُقص من الفراغات قبل الحفظ
func TestRenameTrimsSurroundingSpaces(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	b := createAccount(t, svc, "علي", "0933", "customer_owes", "100")

	out, err := svc.RenameAccount(RenameAccountInput{ID: b.ID, Name: "   خالد   "})
	if err != nil {
		t.Fatal(err)
	}
	if out.CustomerName != "خالد" {
		t.Fatalf("الاسم يجب أن يُحفظ بلا فراغات: %q", out.CustomerName)
	}
}

// 4) الاسم الفارغ أو المكوّن من فراغات فقط يُرفض
func TestRenameRejectsEmptyOrBlankName(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	b := createAccount(t, svc, "نور", "0944", "customer_owes", "100")

	for _, name := range []string{"", " ", "\t", "   \n  "} {
		if _, err := svc.RenameAccount(RenameAccountInput{ID: b.ID, Name: name}); err == nil {
			t.Fatalf("الاسم %q يجب أن يُرفض", name)
		}
	}
	after := findBalance(t, svc, "نور", "customer_owes")
	if after.ID != b.ID {
		t.Fatal("الحساب يجب أن يبقى كما هو بعد الرفض")
	}
}

// 5) الحد 80 حرفاً: 80 مقبول، و81 مرفوض، والعدّ بالحروف لا بالبايت
func TestRenameNameLengthLimitCountsCharacters(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	b := createAccount(t, svc, "زيد", "0955", "customer_owes", "100")

	// الحرف العربي يأخذ بايتين، فـ80 حرفاً = 160 بايت: يجب أن يُقبل
	ok80 := strings.Repeat("ع", 80)
	if _, err := svc.RenameAccount(RenameAccountInput{ID: b.ID, Name: ok80}); err != nil {
		t.Fatalf("80 حرفاً يجب أن تُقبل: %v", err)
	}

	tooLong := strings.Repeat("ع", 81)
	if _, err := svc.RenameAccount(RenameAccountInput{ID: b.ID, Name: tooLong}); err == nil {
		t.Fatal("81 حرفاً يجب أن تُرفض")
	}
	after := findBalance(t, svc, ok80, "customer_owes")
	if after.ID != b.ID {
		t.Fatal("الاسم الطويل المرفوض لا يجب أن يغيّر الحساب")
	}
}

// 6) معرّف غير موجود يُرفض بخطأ واضح
func TestRenameRejectsMissingAccount(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	createAccount(t, svc, "ليلى", "0966", "customer_owes", "100")

	_, err := svc.RenameAccount(RenameAccountInput{ID: 99999, Name: "شيء"})
	if err == nil {
		t.Fatal("حساب غير موجود يجب أن يُرفض")
	}
	if !strings.Contains(err.Error(), "غير موجود") {
		t.Fatalf("رسالة الخطأ غير واضحة: %v", err)
	}
}

// 7) الاسم المطابق تماماً لحساب آخر يُرفض، ولا يتغير أي حساب
func TestRenameRejectsExactNameOfAnotherAccount(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	a := createAccount(t, svc, "حسن", "0971", "customer_owes", "100")
	createAccount(t, svc, "كريم", "0972", "customer_owes", "200")

	if _, err := svc.RenameAccount(RenameAccountInput{ID: a.ID, Name: "كريم"}); err == nil {
		t.Fatal("الاسم المكرر يجب أن يُرفض")
	}
	still := findBalance(t, svc, "حسن", "customer_owes")
	if still.ID != a.ID {
		t.Fatal("الحساب الأصلي يجب أن يبقى باسمه")
	}
	if accountsCount(t, svc) != 2 {
		t.Fatal("عدد الحسابات يجب أن يبقى 2")
	}
}

// 8) التكرار يُكشف بغض النظر عن حالة الأحرف والفراغات
func TestRenameRejectsDuplicateIgnoringCaseAndSpaces(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	a := createAccount(t, svc, "Ahmed", "0981", "customer_owes", "100")
	createAccount(t, svc, "Sami", "0982", "customer_owes", "100")

	for _, dup := range []string{"sami", "SAMI", "  Sami  ", "sAmI"} {
		if _, err := svc.RenameAccount(RenameAccountInput{ID: a.ID, Name: dup}); err == nil {
			t.Fatalf("الاسم %q يجب أن يُعدّ مكرراً لـ Sami", dup)
		}
	}
}

// 9) تغيير حالة أحرف الاسم لنفس الحساب مسموح (ليس تكراراً لحساب آخر)
func TestRenameOwnAccountCaseChangeIsAllowed(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	a := createAccount(t, svc, "omar", "0991", "customer_owes", "100")

	out, err := svc.RenameAccount(RenameAccountInput{ID: a.ID, Name: "Omar"})
	if err != nil {
		t.Fatalf("تصحيح حالة الأحرف لنفس الحساب يجب أن يُقبل: %v", err)
	}
	if out.CustomerName != "Omar" || out.ID != a.ID {
		t.Fatalf("النتيجة غير صحيحة: %q id=%d", out.CustomerName, out.ID)
	}
}

// 10) إعادة نفس الاسم بعد الحفظ لا تُحدث خطأ ولا تغيّر شيئاً
func TestRenameToSameNameIsNoOp(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	a := createAccount(t, svc, "باسم", "0111", "customer_owes", "100")

	out, err := svc.RenameAccount(RenameAccountInput{ID: a.ID, Name: "باسم"})
	if err != nil {
		t.Fatalf("إعادة الاسم نفسه يجب أن تنجح: %v", err)
	}
	if out.CustomerName != "باسم" || out.RemainingMinor != a.RemainingMinor {
		t.Fatal("إعادة الاسم نفسه غيّرت الحساب")
	}
}

// 11) بعد التغيير، الاسم القديم يُنشئ حساباً جديداً، والاسم الجديد يصل للحساب نفسه
func TestRenameThenAdjustRoutesByNewNameOnly(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	a := createAccount(t, svc, "يوسف", "0121", "customer_owes", "1000")

	if _, err := svc.RenameAccount(RenameAccountInput{ID: a.ID, Name: "يونس"}); err != nil {
		t.Fatal(err)
	}

	// الاسم الجديد يصل للحساب نفسه
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "يونس", CustomerPhone: "0121", Amount: "100", Kind: "increase", Method: "outside", Direction: "customer_owes"})
	if accountsCount(t, svc) != 1 {
		t.Fatalf("الاسم الجديد يجب أن يصل للحساب نفسه، والعدد الآن %d", accountsCount(t, svc))
	}
	b := findBalance(t, svc, "يونس", "customer_owes")
	if b.ID != a.ID || b.RemainingMinor != 1100000 {
		t.Fatalf("الرصيد بعد الإضافة غير صحيح: id=%d remaining=%d", b.ID, b.RemainingMinor)
	}

	// الاسم القديم لم يعد يشير لشيء، فيُنشأ حساب جديد
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "يوسف", CustomerPhone: "0121", Amount: "50", Kind: "increase", Method: "outside", Direction: "customer_owes"})
	if accountsCount(t, svc) != 2 {
		t.Fatalf("الاسم القديم يجب أن ينشئ حساباً جديداً، والعدد الآن %d", accountsCount(t, svc))
	}
}

// 12) التغيير يُحسب كحركة لا تُنشئ حركات جديدة للحساب
func TestRenameDoesNotAddEntries(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	a := createAccount(t, svc, "رامي", "0131", "customer_owes", "100")
	mustAdjust(t, svc, BalanceAdjustInput{CustomerName: "رامي", CustomerPhone: "0131", Amount: "10", Kind: "increase", Method: "outside", Direction: "customer_owes"})
	before := entriesCount(t, svc, a.ID)

	if _, err := svc.RenameAccount(RenameAccountInput{ID: a.ID, Name: "رامز"}); err != nil {
		t.Fatal(err)
	}
	if after := entriesCount(t, svc, a.ID); after != before {
		t.Fatalf("عدد الحركات تغيّر من %d إلى %d", before, after)
	}
}

// 13) تغيير اسم حساب لا يمسّ الحسابات الأخرى
func TestRenameLeavesOtherAccountsUntouched(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	a := createAccount(t, svc, "طارق", "0141", "customer_owes", "100")
	other := createAccount(t, svc, "فادي", "0142", "owed_to_customer", "700")

	if _, err := svc.RenameAccount(RenameAccountInput{ID: a.ID, Name: "طلال"}); err != nil {
		t.Fatal(err)
	}
	o := findBalance(t, svc, "فادي", "owed_to_customer")
	if o.ID != other.ID || o.RemainingMinor != other.RemainingMinor || o.CustomerPhone != "0142" {
		t.Fatal("حساب آخر تأثر بتغيير الاسم")
	}
}

// 14) تغيير الاسم ذهاباً وإياباً يعيد الحساب كما كان
func TestRenameRoundTripRestoresName(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	a := createAccount(t, svc, "ماجد", "0151", "customer_owes", "100")

	if _, err := svc.RenameAccount(RenameAccountInput{ID: a.ID, Name: "مازن"}); err != nil {
		t.Fatal(err)
	}
	if _, err := svc.RenameAccount(RenameAccountInput{ID: a.ID, Name: "ماجد"}); err != nil {
		t.Fatalf("العودة للاسم الأصلي يجب أن تنجح: %v", err)
	}
	b := findBalance(t, svc, "ماجد", "customer_owes")
	if b.ID != a.ID {
		t.Fatal("المعرّف تغيّر بعد الذهاب والإياب")
	}
}

// 15) تغيير اسم حساب لا يترك حسابات إضافية ولا يحذف الحساب
func TestRenameDoesNotCreateOrDeleteAccounts(t *testing.T) {
	m := newTestManager(t)
	svc := NewCashCustomerBalanceService(m)
	a := createAccount(t, svc, "جمال", "0161", "customer_owes", "100")

	if _, err := svc.RenameAccount(RenameAccountInput{ID: a.ID, Name: "جواد"}); err != nil {
		t.Fatal(err)
	}
	if accountsCount(t, svc) != 1 {
		t.Fatalf("عدد الحسابات يجب أن يبقى 1، والعدد %d", accountsCount(t, svc))
	}
}
