package services

import (
	"strings"
	"testing"
)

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

func TestValidPNG(t *testing.T) {
	if validPNG(nil) || validPNG([]byte("hello world")) || validPNG(pngMagic) {
		t.Error("should reject")
	}
	if !validPNG(append(append([]byte{}, pngMagic...), 1, 2, 3)) {
		t.Error("should accept")
	}
}

func TestSanitizeFileName(t *testing.T) {
	cases := map[string]string{
		"":              "تقرير",
		"  ":            "تقرير",
		"سجل/الحركات":   "سجل-الحركات",
		"a:b*c?":        "a-bc",
		"تقرير المخزون": "تقرير المخزون",
	}
	for in, want := range cases {
		if got := sanitizeFileName(in); got != want {
			t.Errorf("sanitizeFileName(%q)=%q want %q", in, got, want)
		}
	}
}

func TestValidateTemplate(t *testing.T) {
	if validateTemplate(`{"tpl":"right"}`) != nil {
		t.Error("valid json rejected")
	}
	if validateTemplate(`{bad`) == nil {
		t.Error("invalid json accepted")
	}
	if validateTemplate(`"`+strings.Repeat("a", maxTemplateBytes)+`"`) == nil {
		t.Error("oversize accepted")
	}
}
