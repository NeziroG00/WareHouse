package stock

import (
	"database/sql"
	"errors"
)

// ErrSectionCorrection يمنع تصحيحاً يجعل رصيد القسم سالباً، أي أن القسم رجّع أو استهلك جزءاً من الكمية.
var ErrSectionCorrection = errors.New("لا يمكن تصحيح هذه الحركة: القسم رجّع أو استهلك جزءاً منها")

// applySectionChange يضيف تغيّر رصيد القسم (بإشارته) للصنف إن كان للقسم سجل لهذا الصنف.
// لا ينشئ سجلاً جديداً، ويرفض أي نتيجة سالبة.
func applySectionChange(tx *sql.Tx, dept sql.NullInt64, item, change int64) error {
	if !dept.Valid || dept.Int64 == 0 || change == 0 {
		return nil
	}
	var tracked int
	if err := tx.QueryRow(`SELECT COUNT(*) FROM section_stock WHERE department_id = ? AND item_id = ?`,
		dept.Int64, item).Scan(&tracked); err != nil {
		return err
	}
	if tracked == 0 {
		return nil
	}
	cur, err := sectionQty(tx, dept.Int64, item)
	if err != nil {
		return err
	}
	next := cur + change
	if next < 0 {
		return ErrSectionCorrection
	}
	_, err = tx.Exec(`UPDATE section_stock SET qty = ? WHERE department_id = ? AND item_id = ?`,
		next, dept.Int64, item)
	return err
}
