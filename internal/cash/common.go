// Package services يحتوي خدمات Wails المكشوفة للواجهة.
package cash

import (
	"database/sql"
	"errors"
	"strconv"
	"strings"
	"time"

	"warehouse-app/internal/db"
	"warehouse-app/internal/money"
)

type base struct{ m *db.Manager }

// Q واجهة مشتركة بين *sql.DB و *sql.Tx.
type Q interface {
	Exec(query string, args ...any) (sql.Result, error)
	Query(query string, args ...any) (*sql.Rows, error)
	QueryRow(query string, args ...any) *sql.Row
}

const isoLayout = "2006-01-02T15:04:05Z"

func nowISO() string { return time.Now().UTC().Format(isoLayout) }

func friendly(err error) error {
	if err == nil {
		return nil
	}
	msg := err.Error()
	switch {
	case strings.Contains(msg, "لا يمكن حذف"):
		return errors.New("لا يمكن حذف السجلات بعد تدوينها؛ استخدم «تصحيح» بدلاً من ذلك")
	case strings.Contains(msg, "idx_cash_sessions_one_open"), strings.Contains(msg, "cash_sessions.status"):
		return errors.New("توجد جلسة مفتوحة بالفعل")
	case strings.Contains(msg, "CHECK constraint failed"):
		return errors.New("قيمة غير صالحة")
	}
	return err
}

func placeholders(n int) string {
	return strings.TrimSuffix(strings.Repeat("?,", n), ",")
}

// cleanText ينظّف نصاً ويتحقق من طوله.
func cleanText(s, label string, max int, required bool) (string, error) {
	s = strings.TrimSpace(s)
	if required && s == "" {
		return "", errors.New(label + " مطلوب")
	}
	if len([]rune(s)) > max {
		return "", errors.New(label + " طويل جداً")
	}
	return s, nil
}

// parseISO يقبل أي صيغة RFC3339 ويعيدها بصيغة القاعدة؛ النص الفارغ يعني «بلا حد».
func parseISO(s string) (string, error) {
	if s == "" {
		return "", nil
	}
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		return "", errors.New("تاريخ غير صالح")
	}
	return t.UTC().Format(isoLayout), nil
}

// rangeBounds يحوّل حدّي فترة (اختياريين) إلى قيم صالحة للمقارنة النصية.
func rangeBounds(from, to string) (string, string, error) {
	f, err := parseISO(from)
	if err != nil {
		return "", "", err
	}
	t, err := parseISO(to)
	if err != nil {
		return "", "", err
	}
	if f == "" {
		f = "0000-01-01T00:00:00Z"
	}
	if t == "" {
		t = "9999-12-31T23:59:59Z"
	}
	return f, t, nil
}

func localDate(iso string) string {
	t, err := time.Parse(time.RFC3339, iso)
	if err != nil {
		return ""
	}
	return t.Local().Format("2006-01-02")
}

func localDateTime(iso string) string {
	t, err := time.Parse(time.RFC3339, iso)
	if err != nil {
		return iso
	}
	return t.Local().Format("2006-01-02 15:04")
}

// ---------- الإعدادات الداخلية ----------

func readSetting(q Q, key, def string) string {
	var v string
	if err := q.QueryRow(`SELECT value FROM settings WHERE key = ?`, key).Scan(&v); err != nil {
		return def
	}
	return v
}

func readDigits(q Q) int {
	n, err := strconv.Atoi(readSetting(q, "currency_minor_digits", "3"))
	if err != nil || n < 0 || n > 4 {
		return 3
	}
	return n
}

func readSheetIncludes(q Q) bool { return readSetting(q, "cash_sheet_includes_expenses", "0") == "1" }

func (b base) digits() int { return readDigits(b.m.DB()) }

// parseAmount يحلّل مبلغاً مكتوباً. allowZero للتصحيح فقط (0 = ملغاة).
func parseAmount(s string, digits int, allowZero bool, label string) (int64, error) {
	v, err := money.Parse(s, digits)
	if err != nil {
		return 0, errors.New(label + ": " + err.Error())
	}
	if v == 0 && !allowZero {
		return 0, errors.New(label + " يجب أن يكون أكبر من صفر")
	}
	return v, nil
}
