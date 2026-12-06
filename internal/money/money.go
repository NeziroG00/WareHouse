// Package money يحوّل المبالغ بين النص والأعداد الصحيحة بأصغر وحدة (بلا أخطاء الفاصلة العشرية).
package money

import (
	"errors"
	"strconv"
	"strings"
)

const maxIntDigits = 12

var normalizer = strings.NewReplacer(
	"٠", "0", "١", "1", "٢", "2", "٣", "3", "٤", "4", "٥", "5", "٦", "6", "٧", "7", "٨", "8", "٩", "9",
	"۰", "0", "۱", "1", "۲", "2", "۳", "3", "۴", "4", "۵", "5", "۶", "6", "۷", "7", "۸", "8", "۹", "9",
	"٫", ".", "،", ".", ",", ".", "٬", "",
	" ", "", "\u00a0", "", "\u200e", "", "\u200f", "",
)

// Parse يحوّل نصاً مثل «12.5» أو «١٢٫٥» أو «12,5» إلى أصغر وحدة.
// الفاصلة تُعامَل كفاصلة عشرية دائماً، ولا يُدعم فاصل الآلاف.
func Parse(s string, digits int) (int64, error) {
	if digits < 0 || digits > 6 {
		return 0, errors.New("إعداد الخانات العشرية غير صالح")
	}
	t := normalizer.Replace(strings.TrimSpace(s))
	if t == "" {
		return 0, errors.New("المبلغ مطلوب")
	}
	if strings.HasPrefix(t, "-") {
		return 0, errors.New("المبلغ لا يمكن أن يكون سالباً")
	}
	parts := strings.Split(t, ".")
	if len(parts) > 2 {
		return 0, errors.New("المبلغ غير صالح: استخدم فاصلة عشرية واحدة فقط")
	}
	intPart := parts[0]
	frac := ""
	if len(parts) == 2 {
		frac = parts[1]
	}
	if intPart == "" && frac == "" {
		return 0, errors.New("المبلغ غير صالح")
	}
	if !onlyDigits(intPart) || !onlyDigits(frac) {
		return 0, errors.New("المبلغ غير صالح: أرقام فقط")
	}
	if len(frac) > digits {
		return 0, errors.New("عدد الخانات العشرية أكبر من المسموح (" + strconv.Itoa(digits) + ")")
	}
	if len(strings.TrimLeft(intPart, "0")) > maxIntDigits {
		return 0, errors.New("المبلغ كبير جداً")
	}
	frac += strings.Repeat("0", digits-len(frac))
	var whole int64
	if intPart != "" {
		n, err := strconv.ParseInt(intPart, 10, 64)
		if err != nil {
			return 0, errors.New("المبلغ كبير جداً")
		}
		whole = n
	}
	var f int64
	if frac != "" {
		n, err := strconv.ParseInt(frac, 10, 64)
		if err != nil {
			return 0, errors.New("المبلغ غير صالح")
		}
		f = n
	}
	return whole*pow10(digits) + f, nil
}

func onlyDigits(s string) bool {
	for _, r := range s {
		if r < '0' || r > '9' {
			return false
		}
	}
	return true
}

func pow10(n int) int64 {
	v := int64(1)
	for i := 0; i < n; i++ {
		v *= 10
	}
	return v
}

// Format يعيد المبلغ كنص عشري ثابت الخانات (مثل 12.500) بلا فواصل آلاف، مناسب للتصدير.
func Format(minor int64, digits int) string {
	neg := minor < 0
	if neg {
		minor = -minor
	}
	p := pow10(digits)
	whole := minor / p
	s := strconv.FormatInt(whole, 10)
	if digits > 0 {
		f := strconv.FormatInt(minor%p, 10)
		s += "." + strings.Repeat("0", digits-len(f)) + f
	}
	if neg {
		return "-" + s
	}
	return s
}
