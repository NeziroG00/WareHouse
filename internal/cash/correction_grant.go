package cash

import "database/sql"

// AdminAllowed يخبر الصندوق إن كان الوضع الإداري مفعّلاً. تضبطه خدمات البرنامج عند إنشاء الوضع الإداري.
var AdminAllowed func() bool

// CorrectClosedGrantKey مفتاح الإذن المحفوظ الذي يمنحه المدير لتصحيح المصروفات بعد إغلاق جلساتها.
const CorrectClosedGrantKey = "allow_correct_closed"

// CorrectClosedAllowed يعيد هل يُسمح بتصحيح مصروف بعد إغلاق جلسته:
// الوضع الإداري مفعّل، أو المدير منح الإذن المحفوظ. المستخدم العادي بلا هذين لا يصحّح.
func CorrectClosedAllowed(tx *sql.Tx) bool {
	if AdminAllowed != nil && AdminAllowed() {
		return true
	}
	var v string
	err := tx.QueryRow(`SELECT value FROM settings WHERE key = ?`, CorrectClosedGrantKey).Scan(&v)
	return err == nil && v == "1"
}
