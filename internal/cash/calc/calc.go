// Package calc يحتوي حساب إغلاق الجلسة (المتوقع والفرق) بلا أي اعتماد على قاعدة البيانات.
package calc

type Status string

const (
	Balanced Status = "balanced" // مطابق
	Shortage Status = "shortage" // عجز
	Surplus  Status = "surplus"  // زيادة
)

type Result struct {
	ExpensesMinor int64  // مجموع مصروفات الصندوق في الجلسة
	PayoutsMinor  int64  // مجموع تسديدات الباقي
	ExpectedMinor int64  // المبلغ المتوقع وجوده في الدرج
	DiffMinor     int64  // الفعلي − المتوقع (سالب = عجز)
	Status        Status // الحالة
}

// Compute يحسب نتيجة الإغلاق.
//
//	paper    المبلغ المكتوب في الكشف الورقي
//	expenses مجموع ما خرج من الدرج خلال الجلسة
//	payouts  مجموع تسديدات الباقي
//	counted  المبلغ الفعلي الذي عُدَّ في الدرج
//	sheetIncludesExpenses  هل الكشف الورقي محسوب بعد خصم مصروفات الصندوق أصلاً؟
//
// إن كان الكشف لا يشمل المصروفات فالمتوقع = الكشف − المصروفات، وإلا فالمتوقع = الكشف.
func Compute(paper, expenses, payouts, counted int64, sheetIncludesExpenses bool) Result {
	expected := paper - payouts
	if !sheetIncludesExpenses {
		expected -= expenses
	}
	diff := counted - expected
	st := Balanced
	switch {
	case diff < 0:
		st = Shortage
	case diff > 0:
		st = Surplus
	}
	return Result{ExpensesMinor: expenses, PayoutsMinor: payouts, ExpectedMinor: expected, DiffMinor: diff, Status: st}
}
