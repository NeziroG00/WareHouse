package stock

import (
	"database/sql"
	"errors"
)

// ErrSectionShort يمنع حذف حركة إن كان القسم قد رجّع أو استهلك جزءاً مما أُرسل إليه.
var ErrSectionShort = errors.New("لا يمكن حذف هذه الحركة: القسم رجّع أو استهلك جزءاً منها، احذف الترجيع أولاً")

// reverseSection يعكس أثر حركة على رصيد القسم. أثر أي حركة على القسم هو delta نفسها:
// الصرف إليه قيمته سالبة فيُنقص من المخزن ويرفع رصيد القسم، فعكسه إضافة delta (يُنقص الرصيد)،
// والترجيع قيمته موجبة فيُنقص الرصيد، فعكسه إضافة delta (يرفعه). لا يُعدَّل الرصيد إن لم يكن للصنف سجل قسم.
func reverseSection(tx *sql.Tx, movementID int64) error {
	var dept sql.NullInt64
	var item, delta int64
	if err := tx.QueryRow(`SELECT department_id, item_id, delta FROM movements WHERE id = ?`, movementID).
		Scan(&dept, &item, &delta); err != nil {
		return err
	}
	if !dept.Valid || dept.Int64 == 0 || delta == 0 {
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
	next := cur + delta
	if next < 0 {
		return ErrSectionShort
	}
	_, err = tx.Exec(`UPDATE section_stock SET qty = ? WHERE department_id = ? AND item_id = ?`,
		next, dept.Int64, item)
	return err
}
