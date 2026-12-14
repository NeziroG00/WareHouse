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
	PayoutsMinor  int64  // مجموع تسديدات الباقي (تسليم نقدي فعلي فقط)
	DebtsMinor    int64  // دَين جديد داخل الجلسة: يخفض المتوقع، ولا يُعد تسليماً نقدياً
	ExpectedMinor int64  // المبلغ المتوقع وجوده في الدرج
	DiffMinor     int64  // الفعلي − المتوقع (سالب = عجز)
	Status        Status // الحالة
}

// Compute يحسب نتيجة الإغلاق.
//
//	paper    المبلغ المكتوب في الكشف الورقي
//	expenses مجموع ما خرج من الدرج خلال الجلسة
//	payouts  مجموع تسديدات الباقي
//	debts    مجموع الدَين الجديد المسجَّل داخل الجلسة
//	counted  المبلغ الفعلي الذي عُدَّ في الدرج
//	sheetIncludesExpenses  هل الكشف الورقي محسوب بعد خصم مصروفات الصندوق أصلاً؟
//
// المتوقع = الكشف − التسديدات − الدَين الداخلي، ويُطرح المصروف أيضاً إن لم يكن الكشف يشمله.
func Compute(paper, expenses, payouts, debts, counted int64, sheetIncludesExpenses bool) Result {
	expected := paper - payouts - debts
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
	return Result{ExpensesMinor: expenses, PayoutsMinor: payouts, DebtsMinor: debts, ExpectedMinor: expected, DiffMinor: diff, Status: st}
}
