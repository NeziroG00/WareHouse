package stock

import "testing"

// تصحيح حركة صرف إلى قسم يجب أن يعكس أثرها على رصيد القسم كما يعكس المخزن.
// (هذا الاختبار يُظهر فجوة معروفة: التصحيح يعيد المخزن لكن لا يعدّل رصيد القسم.)

func TestCorrectingDepartmentIssueRestoresSection(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, "return")
	receive(t, d, 10000)
	before := itemBalance(t, d)
	issue(t, d, 6000)

	var id int64
	if err := d.QueryRow(`SELECT id FROM movements WHERE type = 'out' AND department_id = 1 ORDER BY id DESC LIMIT 1`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	tx, err := d.Begin()
	if err != nil {
		t.Fatal(err)
	}
	if err := CorrectMovement(tx, id); err != nil {
		tx.Rollback()
		t.Fatalf("تصحيح الصرف يجب أن ينجح: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if after := itemBalance(t, d); after != before {
		t.Fatalf("رصيد المخزن بعد تصحيح الصرف = %d والمتوقع %d", after, before)
	}
	if q, _ := sectionQty(d, 1, 1); q != 0 {
		t.Fatalf("رصيد القسم بعد تصحيح الصرف = %d والمتوقع 0", q)
	}
}
