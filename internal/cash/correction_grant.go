package cash

import (
	"database/sql"
	"errors"

	"warehouse-app/internal/cash/calc"
)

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

// recomputeClosing يعيد حساب إغلاق محفوظ بعد تغيّر مصروفات جلسته، بالمعادلة نفسها التي تُستعمل عند الإغلاق.
// الكشف الورقي والمبلغ الفعلي والتسديدات والديون تبقى كما سُجّلت، ويتحدّث المصروف والمتوقع والفرق.
func recomputeClosing(tx *sql.Tx, sid int64) error {
	var paper, counted, payouts, debts int64
	var includes int
	err := tx.QueryRow(`SELECT paper_minor, counted_minor, sheet_includes_expenses, payouts_minor, debts_minor
		FROM cash_closings WHERE session_id = ?`, sid).Scan(&paper, &counted, &includes, &payouts, &debts)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	var exp int64
	if err := tx.QueryRow(`SELECT COALESCE(SUM(amount_minor), 0) FROM cash_expenses WHERE session_id = ?`, sid).Scan(&exp); err != nil {
		return err
	}
	r := calc.Compute(paper, exp, payouts, debts, counted, includes == 1)
	_, err = tx.Exec(`UPDATE cash_closings SET expenses_minor = ?, expected_minor = ?, diff_minor = ? WHERE session_id = ?`,
		exp, r.ExpectedMinor, r.DiffMinor, sid)
	return err
}
