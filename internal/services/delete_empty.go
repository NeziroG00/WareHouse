package services

import (
	"database/sql"
	"errors"
	"fmt"
)

// countRows يعيد عدد الصفوف لاستعلام COUNT واحد داخل المعاملة.
func countRows(tx *sql.Tx, q string, args ...any) (int64, error) {
	var n int64
	err := tx.QueryRow(q, args...).Scan(&n)
	return n, err
}

// DeleteEmpty يحذف الصنف نهائياً فقط إذا كان رصيده صفراً، ولا توجد له حركات ولا ترحيلات أقسام.
// صفوف رصيد الأقسام الفارغة (صفر) تُحذف معه لأنها لا تحمل تاريخاً.
func (s *ItemService) DeleteEmpty(id int64) error {
	if err := requireAdmin(); err != nil {
		return err
	}
	tx, err := s.m.DB().Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var bal int64
	if err := tx.QueryRow(`SELECT balance FROM items WHERE id = ?`, id).Scan(&bal); errors.Is(err, sql.ErrNoRows) {
		return errors.New("الصنف غير موجود")
	} else if err != nil {
		return err
	}
	if bal != 0 {
		return fmt.Errorf("لا يمكن حذف الصنف لأن رصيده %d، صفّر الرصيد أولاً أو عطّل الصنف", bal)
	}
	if n, err := countRows(tx, `SELECT COUNT(*) FROM movements WHERE item_id = ?`, id); err != nil {
		return err
	} else if n > 0 {
		return errors.New("لا يمكن حذف صنف له حركات مسجلة، يمكن تعطيله بدلاً من ذلك")
	}
	if n, err := countRows(tx, `SELECT COUNT(*) FROM section_postings WHERE item_id = ?`, id); err != nil {
		return err
	} else if n > 0 {
		return errors.New("لا يمكن حذف صنف له ترحيلات أقسام مسجلة، يمكن تعطيله بدلاً من ذلك")
	}
	if n, err := countRows(tx, `SELECT COUNT(*) FROM section_stock WHERE item_id = ? AND qty <> 0`, id); err != nil {
		return err
	} else if n > 0 {
		return errors.New("لا يمكن حذف صنف متبقٍّ منه عند أحد الأقسام")
	}
	for _, q := range []string{
		`DELETE FROM section_stock WHERE item_id = ?`,
		`DELETE FROM item_units WHERE item_id = ?`,
		`DELETE FROM items WHERE id = ?`,
	} {
		if _, err := tx.Exec(q, id); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// DeleteEmpty يحذف المستودع نهائياً فقط إذا لم يكن فيه أي صنف ولا توجد له حركات.
func (s *WarehouseService) DeleteEmpty(id int64) error {
	if err := requireAdmin(); err != nil {
		return err
	}
	tx, err := s.m.DB().Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var exists int64
	if err := tx.QueryRow(`SELECT COUNT(*) FROM warehouses WHERE id = ?`, id).Scan(&exists); err != nil {
		return err
	}
	if exists == 0 {
		return errors.New("المستودع غير موجود")
	}
	if n, err := countRows(tx, `SELECT COUNT(*) FROM items WHERE warehouse_id = ?`, id); err != nil {
		return err
	} else if n > 0 {
		return fmt.Errorf("لا يمكن حذف المستودع لأن فيه %d صنفاً، احذفها أو انقلها أولاً", n)
	}
	if n, err := countRows(tx, `SELECT COUNT(*) FROM movements WHERE warehouse_id = ?`, id); err != nil {
		return err
	} else if n > 0 {
		return errors.New("لا يمكن حذف مستودع له حركات مسجلة، يمكن تعطيله بدلاً من ذلك")
	}
	if _, err := tx.Exec(`DELETE FROM warehouses WHERE id = ?`, id); err != nil {
		return err
	}
	return tx.Commit()
}

// DeleteEmpty يحذف القسم نهائياً فقط إذا لم تكن له حركات ولا ترحيلات ولا رصيد عنده.
func (s *DepartmentService) DeleteEmpty(id int64) error {
	if err := requireAdmin(); err != nil {
		return err
	}
	tx, err := s.m.DB().Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var exists int64
	if err := tx.QueryRow(`SELECT COUNT(*) FROM departments WHERE id = ?`, id).Scan(&exists); err != nil {
		return err
	}
	if exists == 0 {
		return errors.New("القسم غير موجود")
	}
	if n, err := countRows(tx, `SELECT COUNT(*) FROM movements WHERE department_id = ?`, id); err != nil {
		return err
	} else if n > 0 {
		return errors.New("لا يمكن حذف قسم له حركات مسجلة، يمكن تعطيله بدلاً من ذلك")
	}
	if n, err := countRows(tx, `SELECT COUNT(*) FROM section_postings WHERE department_id = ?`, id); err != nil {
		return err
	} else if n > 0 {
		return errors.New("لا يمكن حذف قسم له ترحيلات مسجلة، يمكن تعطيله بدلاً من ذلك")
	}
	if n, err := countRows(tx, `SELECT COUNT(*) FROM section_stock WHERE department_id = ? AND qty <> 0`, id); err != nil {
		return err
	} else if n > 0 {
		return errors.New("لا يمكن حذف قسم متبقٍّ عنده أصناف، رجّعها أو رحّلها أولاً")
	}
	for _, q := range []string{
		`DELETE FROM section_stock WHERE department_id = ?`,
		`DELETE FROM section_settings WHERE department_id = ?`,
		`DELETE FROM departments WHERE id = ?`,
	} {
		if _, err := tx.Exec(q, id); err != nil {
			return err
		}
	}
	return tx.Commit()
}
