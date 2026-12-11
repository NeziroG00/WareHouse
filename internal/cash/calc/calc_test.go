package calc

import "testing"

func TestCompute(t *testing.T) {
	cases := []struct {
		name                     string
		paper, exp, pay, counted int64
		includes                 bool
		wantExpected, wantDiff   int64
		wantStatus               Status
	}{
		{"مطابق", 1000, 50, 0, 950, false, 950, 0, Balanced},
		{"عجز", 1000, 50, 0, 900, false, 950, -50, Shortage},
		{"زيادة", 1000, 50, 0, 960, false, 950, 10, Surplus},
		{"الكشف يشمل المصروفات", 950, 50, 0, 950, true, 950, 0, Balanced},
		{"بلا مصروفات", 500, 0, 0, 495, false, 500, -5, Shortage},
		{"تسديد باقي مطابق", 1000, 50, 100, 850, false, 850, 0, Balanced},
		{"تسديد باقي مع عجز", 1000, 50, 100, 800, false, 850, -50, Shortage},
		{"تسديد والكشف يشمل المصروفات", 950, 50, 100, 850, true, 850, 0, Balanced},
		{"تسديد فقط", 500, 0, 120, 380, false, 380, 0, Balanced},
	}
	for _, c := range cases {
		r := Compute(c.paper, c.exp, c.pay, c.counted, c.includes)
		if r.ExpectedMinor != c.wantExpected || r.DiffMinor != c.wantDiff || r.Status != c.wantStatus {
			t.Errorf("%s: حصلنا على %+v", c.name, r)
		}
		if r.PayoutsMinor != c.pay || r.ExpensesMinor != c.exp {
			t.Errorf("%s: المجاميع غير محفوظة في النتيجة: %+v", c.name, r)
		}
	}
}
