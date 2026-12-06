package calc

import "testing"

func TestCompute(t *testing.T) {
	cases := []struct {
		name                     string
		paper, exp, counted      int64
		includes                 bool
		wantExpected, wantDiff   int64
		wantStatus               Status
	}{
		{"مطابق", 1000, 50, 950, false, 950, 0, Balanced},
		{"عجز", 1000, 50, 900, false, 950, -50, Shortage},
		{"زيادة", 1000, 50, 960, false, 950, 10, Surplus},
		{"الكشف يشمل المصروفات", 950, 50, 950, true, 950, 0, Balanced},
		{"بلا مصروفات", 500, 0, 495, false, 500, -5, Shortage},
	}
	for _, c := range cases {
		r := Compute(c.paper, c.exp, c.counted, c.includes)
		if r.ExpectedMinor != c.wantExpected || r.DiffMinor != c.wantDiff || r.Status != c.wantStatus {
			t.Errorf("%s: حصلنا على %+v", c.name, r)
		}
	}
}
