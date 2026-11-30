// Package units يحوّل بين وحدات القياس ويعرض الكميات بشكل مقروء.
// كل الكميات في القاعدة أعداد صحيحة بأصغر وحدة (وحدة الأساس).
package units

import (
	"errors"
	"fmt"
	"math/big"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"
)

type Unit struct {
	ID     int64  `json:"id"`
	Name   string `json:"name"`
	Factor int64  `json:"factor"` // عدد وحدات الأساس في هذه الوحدة (الأساس = 1)
}

const (
	MaxQty    int64 = 1_000_000_000_000_000
	MaxFactor int64 = 1_000_000_000_000
)

var (
	ErrInvalidQty = errors.New("أدخل كمية صحيحة أكبر من صفر")
	ErrFractional = errors.New("الكمية أدق من أصغر وحدة للصنف؛ استخدم وحدة أصغر أو عدداً صحيحاً")
	ErrTooLarge   = errors.New("الكمية كبيرة جداً")
)

var decimalRe = regexp.MustCompile(`^\d{1,12}(\.\d{1,6})?$`)

// normalize يقبل الأرقام العربية والفاصلة العشرية العربية ويحذف المسافات.
func normalize(s string) string {
	var b strings.Builder
	for _, r := range s {
		switch {
		case r >= '٠' && r <= '٩':
			b.WriteRune('0' + (r - '٠'))
		case r >= '۰' && r <= '۹':
			b.WriteRune('0' + (r - '۰'))
		case r == '٫' || r == ',' || r == '،':
			b.WriteRune('.')
		case r == ' ' || r == '\t' || r == ' ':
		default:
			b.WriteRune(r)
		}
	}
	return b.String()
}

// ToBase يحوّل كمية نصية عشرية بوحدة معامل تحويلها factor إلى وحدة الأساس.
// يرفض أي ناتج غير صحيح (كسر من وحدة الأساس).
func ToBase(qty string, factor int64, allowZero bool) (int64, error) {
	s := normalize(qty)
	if !decimalRe.MatchString(s) || factor < 1 {
		return 0, ErrInvalidQty
	}
	r, ok := new(big.Rat).SetString(s)
	if !ok {
		return 0, ErrInvalidQty
	}
	r.Mul(r, new(big.Rat).SetInt64(factor))
	if !r.IsInt() {
		return 0, ErrFractional
	}
	n := r.Num()
	if !n.IsInt64() || n.Int64() > MaxQty {
		return 0, ErrTooLarge
	}
	v := n.Int64()
	if v == 0 && !allowZero {
		return 0, ErrInvalidQty
	}
	return v, nil
}

func sortedDesc(us []Unit) []Unit {
	c := append([]Unit(nil), us...)
	sort.Slice(c, func(i, j int) bool { return c[i].Factor > c[j].Factor })
	return c
}

// Format يعرض الكمية مقسّمة على الوحدات: "2 كيس و 15 كيلو".
func Format(n int64, us []Unit, baseName string) string {
	if n <= 0 {
		return "0 " + baseName
	}
	var parts []string
	rem := n
	for _, u := range sortedDesc(us) {
		if u.Factor < 1 {
			continue
		}
		if q := rem / u.Factor; q > 0 {
			parts = append(parts, strconv.FormatInt(q, 10)+" "+u.Name)
			rem -= q * u.Factor
		}
	}
	if rem > 0 {
		parts = append(parts, strconv.FormatInt(rem, 10)+" "+baseName)
	}
	return strings.Join(parts, " و ")
}

// BestExact يعيد أكبر وحدة تقسم الكمية بلا كسر، لعرضها في حقول التعديل.
func BestExact(n int64, us []Unit, baseName string) (qty string, unit string) {
	if n <= 0 {
		return "0", baseName
	}
	for _, u := range sortedDesc(us) {
		if u.Factor >= 1 && n%u.Factor == 0 {
			return strconv.FormatInt(n/u.Factor, 10), u.Name
		}
	}
	return strconv.FormatInt(n, 10), baseName
}

// Validate يتحقق من الوحدات الإضافية ويعيد القائمة الكاملة مع وحدة الأساس (المعامل 1).
func Validate(base string, extra []Unit) ([]Unit, error) {
	base = strings.TrimSpace(base)
	if err := checkName(base, "وحدة الأساس"); err != nil {
		return nil, err
	}
	out := []Unit{{Name: base, Factor: 1}}
	seenName := map[string]bool{strings.ToLower(base): true}
	seenFactor := map[int64]bool{1: true}
	for _, u := range extra {
		name := strings.TrimSpace(u.Name)
		if name == "" && u.Factor == 0 {
			continue // صف فارغ
		}
		if err := checkName(name, "اسم الوحدة"); err != nil {
			return nil, err
		}
		if u.Factor < 2 || u.Factor > MaxFactor {
			return nil, fmt.Errorf("معامل التحويل للوحدة «%s» يجب أن يكون عدداً صحيحاً أكبر من 1", name)
		}
		if seenName[strings.ToLower(name)] {
			return nil, fmt.Errorf("الوحدة «%s» مكررة", name)
		}
		if seenFactor[u.Factor] {
			return nil, fmt.Errorf("وحدتان بنفس معامل التحويل (%d)", u.Factor)
		}
		seenName[strings.ToLower(name)] = true
		seenFactor[u.Factor] = true
		out = append(out, Unit{Name: name, Factor: u.Factor})
	}
	return out, nil
}

func checkName(n, label string) error {
	if n == "" {
		return fmt.Errorf("%s مطلوب", label)
	}
	if utf8.RuneCountInString(n) > 30 {
		return fmt.Errorf("%s طويل جداً", label)
	}
	return nil
}
