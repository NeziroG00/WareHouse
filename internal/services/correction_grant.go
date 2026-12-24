package services

import (
	"database/sql"
	"errors"
)

// SetCorrectClosedGrant يمنح المستخدم العادي إذن تصحيح المصروفات بعد إغلاق جلساتها، أو يسحبه. يتطلب الوضع الإداري.
func (s *AdminService) SetCorrectClosedGrant(on bool) error {
	if !s.Status() {
		return errors.New("هذا الإجراء يتطلب الوضع الإداري")
	}
	v := "0"
	if on {
		v = "1"
	}
	_, err := s.m.DB().Exec(`INSERT INTO settings(key, value) VALUES ('allow_correct_closed', ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, v)
	return err
}

// CorrectClosedGrant يعيد هل الإذن ممنوح حالياً، وهو مقروء للجميع لعرضه في الواجهة.
func (s *AdminService) CorrectClosedGrant() (bool, error) {
	var v string
	err := s.m.DB().QueryRow(`SELECT value FROM settings WHERE key = 'allow_correct_closed'`).Scan(&v)
	if errors.Is(err, sql.ErrNoRows) {
		return false, nil
	}
	return v == "1", err
}
