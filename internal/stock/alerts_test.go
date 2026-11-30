package stock

import "testing"

func TestAlertLevel(t *testing.T) {
	cases := []struct {
		bal, min, pct int64
		want          string
	}{
		{5, 10, 20, AlertLow},
		{10, 10, 20, AlertLow},
		{11, 10, 20, AlertNear},
		{12, 10, 20, AlertNear},
		{13, 10, 20, AlertOK},
		{11, 10, 0, AlertOK},
		{0, 0, 20, AlertOK},
		{100, 0, 20, AlertOK},
	}
	for _, c := range cases {
		if got := AlertLevel(c.bal, c.min, c.pct); got != c.want {
			t.Errorf("AlertLevel(%d,%d,%d)=%s want %s", c.bal, c.min, c.pct, got, c.want)
		}
	}
}
