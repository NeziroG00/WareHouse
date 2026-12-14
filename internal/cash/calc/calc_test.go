package calc

import "testing"

func TestCompute(t *testing.T) {
	cases := []struct {
		name                            string
		paper, exp, pay, debts, counted int64
		includes                        bool
		wantExpected, wantDiff          int64
		wantStatus                      Status
	}{
		{"مطابق", 1000, 50, 0, 0, 950, false, 950, 0, Balanced},
		{"عجز", 1000, 50, 0, 0, 900, false, 950, -50, Shortage},
		{"زيادة", 1000, 50, 0, 0, 960, false, 950, 10, Surplus},
		{"الكشف يشمل المصروفات", 950, 50, 0, 0, 950, true, 950, 0, Balanced},
		{"بلا مصروفات", 500, 0, 0, 0, 495, false, 500, -5, Shortage},
		{"تسديد باقي مطابق", 1000, 50, 100, 0, 850, false, 850, 0, Balanced},
		{"تسديد باقي مع عجز", 1000, 50, 100, 0, 800, false, 850, -50, Shortage},
		{"تسديد والكشف يشمل المصروفات", 950, 50, 100, 0, 850, true, 850, 0, Balanced},
		{"تسديد فقط", 500, 0, 120, 0, 380, false, 380, 0, Balanced},
		{"دَين داخل الجلسة يخفض المتوقع", 1000, 0, 0, 1000, 0, false, 0, 0, Balanced},
		{"دَين داخل الجلسة مع تسديد", 1000, 0, 100, 200, 700, false, 700, 0, Balanced},
	}
	for _, c := range cases {
		r := Compute(c.paper, c.exp, c.pay, c.debts, c.counted, c.includes)
		if r.ExpectedMinor != c.wantExpected || r.DiffMinor != c.wantDiff || r.Status != c.wantStatus {
			t.Errorf("%s: حصلنا على %+v", c.name, r)
		}
		if r.PayoutsMinor != c.pay || r.ExpensesMinor != c.exp || r.DebtsMinor != c.debts {
			t.Errorf("%s: المجاميع غير محفوظة في النتيجة: %+v", c.name, r)
		}
	}
}
