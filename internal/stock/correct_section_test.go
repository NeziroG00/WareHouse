package stock

import "testing"

// تصحيح حركة صرف إلى قسم يعكس أثرها على رصيد القسم كما يعكس المخزن.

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

func TestCorrectingIssueAfterPartialReturnIsRefused(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, "return")
	receive(t, d, 10000)
	issue(t, d, 6000)
	tx, _ := d.Begin()
	if _, err := Return(tx, 1, 1, 2000, ""); err != nil {
		tx.Rollback()
		t.Fatal(err)
	}
	tx.Commit()
	stockBefore := itemBalance(t, d)

	var id int64
	if err := d.QueryRow(`SELECT id FROM movements WHERE type = 'out' AND department_id = 1 ORDER BY id DESC LIMIT 1`).Scan(&id); err != nil {
		t.Fatal(err)
	}
	tx, _ = d.Begin()
	err := CorrectMovement(tx, id)
	tx.Rollback()
	if err != ErrSectionCorrection {
		t.Fatalf("تصحيح صرف بعد ترجيع جزئي يجب أن يُرفض، والفعلي %v", err)
	}
	if q, _ := sectionQty(d, 1, 1); q != 4000 {
		t.Fatalf("رصيد القسم تغيّر رغم الرفض: %d", q)
	}
	if itemBalance(t, d) != stockBefore {
		t.Fatal("رصيد المخزن تغيّر رغم الرفض")
	}
}
