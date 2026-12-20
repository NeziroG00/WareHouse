package stock

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"
)

// طرق الأقسام: none = استهلاك مباشر، return = يُسمح بالترجيع يدوياً، auto = ترحيل تلقائي عند الوقت.
const (
	ModeNone   = "none"
	ModeReturn = "return"
	ModeAuto   = "auto"
)

// SectionMode يعيد طريقة القسم، والافتراضي استهلاك مباشر.
func SectionMode(q Q, deptID int64) (string, error) {
	var m string
	err := q.QueryRow(`SELECT mode FROM section_settings WHERE department_id = ?`, deptID).Scan(&m)
	if errors.Is(err, sql.ErrNoRows) {
		return ModeNone, nil
	}
	return m, err
}

// TrackIssue يسجّل الصرف في رصيد القسم إن كان القسم يسمح بالترجيع أو بالترحيل، والصنف قابلاً للترجيع.
// يُستدعى داخل معاملة الصرف نفسها.
func TrackIssue(tx *sql.Tx, itemID, deptID, qty int64) error {
	if deptID == 0 || qty <= 0 {
		return nil
	}
	mode, err := SectionMode(tx, deptID)
	if err != nil {
		return err
	}
	if mode == ModeNone {
		return nil
	}
	var returnable int
	if err := tx.QueryRow(`SELECT returnable FROM items WHERE id = ?`, itemID).Scan(&returnable); err != nil {
		return err
	}
	if returnable == 0 {
		return nil
	}
	_, err = tx.Exec(`INSERT INTO section_stock(department_id, item_id, qty) VALUES(?, ?, ?)
		ON CONFLICT(department_id, item_id) DO UPDATE SET qty = qty + excluded.qty`, deptID, itemID, qty)
	return err
}

// sectionQty الرصيد المتبقي عند القسم لصنف معيّن.
func sectionQty(q Q, deptID, itemID int64) (int64, error) {
	var v int64
	err := q.QueryRow(`SELECT qty FROM section_stock WHERE department_id = ? AND item_id = ?`, deptID, itemID).Scan(&v)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, nil
	}
	return v, err
}

// Return يرجّع كمية من رصيد القسم إلى المخزن. مسموح فقط للقسم الذي طريقته return، ولا يتجاوز المتبقي عنده.
// qty بالوحدة الأساسية للصنف. يعيد الرصيد الجديد للصنف.
func Return(tx *sql.Tx, itemID, deptID, qty int64, note string) (int64, error) {
	if qty <= 0 {
		return 0, errors.New("الكمية المرجعة يجب أن تكون أكبر من صفر")
	}
	mode, err := SectionMode(tx, deptID)
	if err != nil {
		return 0, err
	}
	if mode != ModeReturn {
		return 0, errors.New("هذا القسم لا يسمح بالترجيع")
	}
	var returnable int
	var name string
	if err := tx.QueryRow(`SELECT returnable, name FROM items WHERE id = ?`, itemID).Scan(&returnable, &name); err != nil {
		return 0, err
	}
	if returnable == 0 {
		return 0, fmt.Errorf("الصنف «%s» غير قابل للترجيع", name)
	}
	remaining, err := sectionQty(tx, deptID, itemID)
	if err != nil {
		return 0, err
	}
	if qty > remaining {
		return 0, fmt.Errorf("الكمية المرجعة أكبر من المتبقي عند القسم (%d)", remaining)
	}
	bal, err := Apply(tx, Entry{
		ItemID:       itemID,
		Delta:        qty,
		Type:         TypeIn,
		DepartmentID: deptID,
		Note:         strings.TrimSpace("ترجيع من القسم: " + note),
	})
	if err != nil {
		return 0, err
	}
	// الحركة الأخيرة لهذا الصنف في هذا القسم هي هذا الترجيع: تُعلَّم كترجيع ليظهر في السجل بدلاً من توريد
	if _, err := tx.Exec(`UPDATE movements SET sub_type = 'return' WHERE id = (SELECT MAX(id) FROM movements WHERE item_id = ? AND department_id = ? AND type = 'in')`, itemID, deptID); err != nil {
		return 0, err
	}
	if _, err := tx.Exec(`UPDATE section_stock SET qty = qty - ? WHERE department_id = ? AND item_id = ?`, qty, deptID, itemID); err != nil {
		return 0, err
	}
	return bal, nil
}

// AutoPost يرحّل المتبقي عند الأقسام ذات الترحيل التلقائي كاستهلاك، بعد وقت الترحيل في اليوم نفسه.
// لا يُنشئ حركة مخزون جديدة، لأن الصرف سُجّل خروجاً أصلاً، ويُسجَّل الترحيل في section_postings.
// postTime بصيغة HH:MM. آمن للتكرار: لا يرحّل إلا ما هو متبقٍّ فعلاً. يعيد عدد السطور المرحّلة.
func AutoPost(tx *sql.Tx, now time.Time, postTime string) (int64, error) {
	at, err := time.Parse("15:04", strings.TrimSpace(postTime))
	if err != nil {
		return 0, errors.New("وقت الترحيل يجب أن يكون بالشكل HH:MM")
	}
	due := time.Date(now.Year(), now.Month(), now.Day(), at.Hour(), at.Minute(), 0, 0, now.Location())
	if now.Before(due) {
		return 0, nil
	}
	day := now.Format("2006-01-02")

	// نقرأ الصفوف أولاً ثم نكتب، فلا تُنفَّذ استعلامات داخل حلقة قراءة مفتوحة.
	type row struct{ dept, item, qty int64 }
	var pending []row
	rows, err := tx.Query(`SELECT s.department_id, s.item_id, s.qty FROM section_stock s
		JOIN section_settings g ON g.department_id = s.department_id
		WHERE g.mode = ? AND s.qty > 0`, ModeAuto)
	if err != nil {
		return 0, err
	}
	for rows.Next() {
		var r row
		if err := rows.Scan(&r.dept, &r.item, &r.qty); err != nil {
			rows.Close()
			return 0, err
		}
		pending = append(pending, r)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return 0, err
	}
	rows.Close()

	for _, r := range pending {
		if _, err := tx.Exec(`INSERT INTO section_postings(department_id, item_id, post_date, qty) VALUES(?, ?, ?, ?)
			ON CONFLICT(department_id, item_id, post_date) DO UPDATE SET qty = qty + excluded.qty`,
			r.dept, r.item, day, r.qty); err != nil {
			return 0, err
		}
		if _, err := tx.Exec(`UPDATE section_stock SET qty = 0 WHERE department_id = ? AND item_id = ?`, r.dept, r.item); err != nil {
			return 0, err
		}
	}
	return int64(len(pending)), nil
}

// PostAll يرحّل فوراً المتبقي عند كل الأقسام التي تسمح بالترجيع أو بالترحيل، كاستهلاك نهائي.
// مثل الترحيل التلقائي: لا حركة مخزون جديدة، ويُسجَّل في section_postings، وآمن للتكرار.
func PostAll(tx *sql.Tx, now time.Time) (int64, error) {
	day := now.Format("2006-01-02")
	type row struct{ dept, item, qty int64 }
	var pending []row
	rows, err := tx.Query(`SELECT s.department_id, s.item_id, s.qty FROM section_stock s
		JOIN section_settings g ON g.department_id = s.department_id
		WHERE g.mode IN (?, ?) AND s.qty > 0`, ModeReturn, ModeAuto)
	if err != nil {
		return 0, err
	}
	for rows.Next() {
		var r row
		if err := rows.Scan(&r.dept, &r.item, &r.qty); err != nil {
			rows.Close()
			return 0, err
		}
		pending = append(pending, r)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return 0, err
	}
	rows.Close()
	for _, r := range pending {
		if _, err := tx.Exec(`INSERT INTO section_postings(department_id, item_id, post_date, qty) VALUES(?, ?, ?, ?)
			ON CONFLICT(department_id, item_id, post_date) DO UPDATE SET qty = qty + excluded.qty`,
			r.dept, r.item, day, r.qty); err != nil {
			return 0, err
		}
		if _, err := tx.Exec(`UPDATE section_stock SET qty = 0 WHERE department_id = ? AND item_id = ?`, r.dept, r.item); err != nil {
			return 0, err
		}
	}
	return int64(len(pending)), nil
}
