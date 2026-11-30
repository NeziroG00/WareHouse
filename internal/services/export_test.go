package services

import "testing"

func TestSafe(t *testing.T) {
	cases := map[string]string{
		"":         "",
		"سكر":      "سكر",
		"=1+1":     "'=1+1",
		"+5":       "'+5",
		"-5":       "'-5",
		"@cmd":     "'@cmd",
		"عادي = 1": "عادي = 1",
		"\tتبويب":  "'\tتبويب",
		"12 كيلو":  "12 كيلو",
	}
	for in, want := range cases {
		if got := safe(in); got != want {
			t.Errorf("safe(%q)=%q want %q", in, got, want)
		}
	}
}
