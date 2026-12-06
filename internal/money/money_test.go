package money

import "testing"

func TestParse(t *testing.T) {
	ok := []struct {
		in     string
		digits int
		want   int64
	}{
		{"12", 3, 12000},
		{"12.5", 3, 12500},
		{"12.500", 3, 12500},
		{"0.001", 3, 1},
		{".5", 3, 500},
		{"١٢٫٥", 3, 12500},
		{"12,5", 3, 12500},
		{" 7 ", 3, 7000},
		{"1 250", 3, 1250000},
		{"100", 0, 100},
	}
	for _, c := range ok {
		got, err := Parse(c.in, c.digits)
		if err != nil || got != c.want {
			t.Errorf("Parse(%q,%d) = %d, %v ؛ المتوقع %d", c.in, c.digits, got, err, c.want)
		}
	}
	bad := []string{"", "abc", "-5", "1.2.3", "1.2345", "99999999999999", ".", "1e3"}
	for _, in := range bad {
		if v, err := Parse(in, 3); err == nil {
			t.Errorf("Parse(%q) كان يجب أن يفشل لكنه أعاد %d", in, v)
		}
	}
}

func TestFormat(t *testing.T) {
	cases := []struct {
		in     int64
		digits int
		want   string
	}{
		{12500, 3, "12.500"},
		{1, 3, "0.001"},
		{0, 3, "0.000"},
		{-2500, 3, "-2.500"},
		{100, 0, "100"},
	}
	for _, c := range cases {
		if got := Format(c.in, c.digits); got != c.want {
			t.Errorf("Format(%d,%d) = %q ؛ المتوقع %q", c.in, c.digits, got, c.want)
		}
	}
}
