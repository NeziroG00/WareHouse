package units

import "testing"

var bag = []Unit{{Name: "كيس", Factor: 50000}, {Name: "كيلو", Factor: 1000}, {Name: "جرام", Factor: 1}}

func TestToBase(t *testing.T) {
	ok := []struct {
		in     string
		factor int64
		zero   bool
		want   int64
	}{
		{"1.5", 1000, false, 1500},
		{"1,5", 1000, false, 1500},
		{"٣", 50000, false, 150000},
		{"٢٫٥", 1000, false, 2500},
		{" 10 ", 1, false, 10},
		{"0", 1, true, 0},
		{"0.001", 1000, false, 1},
	}
	for _, c := range ok {
		got, err := ToBase(c.in, c.factor, c.zero)
		if err != nil || got != c.want {
			t.Errorf("ToBase(%q,%d)=%d,%v want %d", c.in, c.factor, got, err, c.want)
		}
	}
	bad := []struct {
		in     string
		factor int64
		err    error
	}{
		{"0.5", 1, ErrFractional},
		{"0", 1, ErrInvalidQty},
		{"", 1, ErrInvalidQty},
		{"abc", 1, ErrInvalidQty},
		{"1e3", 1, ErrInvalidQty},
		{"-1", 1, ErrInvalidQty},
		{"1/2", 1, ErrInvalidQty},
		{"1.0000001", 1, ErrInvalidQty},
		{"999999999999", 50000000000, ErrTooLarge},
	}
	for _, c := range bad {
		if _, err := ToBase(c.in, c.factor, false); err != c.err {
			t.Errorf("ToBase(%q,%d) err=%v want %v", c.in, c.factor, err, c.err)
		}
	}
}

func TestFormat(t *testing.T) {
	cases := map[int64]string{
		0:      "0 جرام",
		250:    "250 جرام",
		1000:   "1 كيلو",
		115000: "2 كيس و 15 كيلو",
		115250: "2 كيس و 15 كيلو و 250 جرام",
	}
	for n, want := range cases {
		if got := Format(n, bag, "جرام"); got != want {
			t.Errorf("Format(%d)=%q want %q", n, got, want)
		}
	}
	// بدون صف للوحدة الأساس في القائمة
	if got := Format(26, []Unit{{Name: "صندوق", Factor: 24}}, "علبة"); got != "1 صندوق و 2 علبة" {
		t.Errorf("got %q", got)
	}
}

func TestBestExact(t *testing.T) {
	cases := []struct {
		n    int64
		q, u string
	}{
		{0, "0", "جرام"},
		{10000, "10", "كيلو"},
		{100000, "2", "كيس"},
		{1500, "1500", "جرام"},
	}
	for _, c := range cases {
		q, u := BestExact(c.n, bag, "جرام")
		if q != c.q || u != c.u {
			t.Errorf("BestExact(%d)=%s %s want %s %s", c.n, q, u, c.q, c.u)
		}
	}
}

func TestValidate(t *testing.T) {
	if us, err := Validate("جرام", []Unit{{Name: "كيلو", Factor: 1000}, {}}); err != nil || len(us) != 2 || us[0].Factor != 1 {
		t.Errorf("valid case failed: %v %v", us, err)
	}
	bad := [][]Unit{
		{{Name: "كيلو", Factor: 1}},
		{{Name: "جرام", Factor: 1000}},
		{{Name: "كيلو", Factor: 1000}, {Name: "كيلو", Factor: 2000}},
		{{Name: "كيلو", Factor: 1000}, {Name: "طن", Factor: 1000}},
		{{Name: "", Factor: 5}},
	}
	for i, extra := range bad {
		if _, err := Validate("جرام", extra); err == nil {
			t.Errorf("case %d should fail", i)
		}
	}
	if _, err := Validate(" ", nil); err == nil {
		t.Error("empty base should fail")
	}
}
