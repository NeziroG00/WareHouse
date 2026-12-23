package stock

import (
	"database/sql"
	"testing"
)

// حذف حركة يعكس أثرها على رصيد القسم، ولا يترك كمية زائدة تُضاف فوق الرصيد عند الترجيع.

// lastMovement يعيد معرّف آخر حركة بنوع معيّن مرتبطة بقسم.
func lastMovement(t *testing.T, d *sql.DB, typ string, dept int64) int64 {
	t.Helper()
	var id int64
	if err := d.QueryRow(`SELECT id FROM movements WHERE type = ? AND department_id = ? ORDER BY id DESC LIMIT 1`,
		typ, dept).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

// deleteMovementTx يحذف حركة داخل معاملة ويُكمل المعاملة، ويعيد الخطأ كما هو.
func deleteMovementTx(t *testing.T, d *sql.DB, id int64) error {
	t.Helper()
	tx, err := d.Begin()
	if err != nil {
		t.Fatal(err)
	}
	if err := DeleteMovement(tx, id); err != nil {
		tx.Rollback()
		return err
	}
	return tx.Commit()
}

func TestDeletingIssueRemovesItFromSectionAndRestoresStock(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, "return")
	receive(t, d, 10000)
	before := itemBalance(t, d)
	issue(t, d, 6000)
	if q, _ := sectionQty(d, 1, 1); q != 6000 {
		t.Fatalf("رصيد القسم بعد الصرف = %d والمتوقع 6000", q)
	}
	id := lastMovement(t, d, "out", 1)
	if err := deleteMovementTx(t, d, id); err != nil {
		t.Fatalf("حذف الصرف يجب أن ينجح: %v", err)
	}
	if q, _ := sectionQty(d, 1, 1); q != 0 {
		t.Fatalf("رصيد القسم بعد حذف الصرف = %d والمتوقع 0", q)
	}
	if after := itemBalance(t, d); after != before {
		t.Fatalf("رصيد المخزن بعد الحذف = %d والمتوقع %d", after, before)
	}
}

func TestDeletingIssueAfterPartialReturnIsRefusedWithoutChanges(t *testing.T) {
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

	id := lastMovement(t, d, "out", 1)
	if err := deleteMovementTx(t, d, id); err != ErrSectionShort {
		t.Fatalf("حذف صرف بعد ترجيع جزئي يجب أن يُرفض بـErrSectionShort، والفعلي %v", err)
	}
	if q, _ := sectionQty(d, 1, 1); q != 4000 {
		t.Fatalf("رصيد القسم تغيّر رغم الرفض: %d", q)
	}
	if itemBalance(t, d) != stockBefore {
		t.Fatal("رصيد المخزن تغيّر رغم الرفض")
	}
}

func TestDeletingReturnPutsQuantityBackInSection(t *testing.T) {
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
	stockAfterReturn := itemBalance(t, d)

	id := lastMovement(t, d, "in", 1)
	if err := deleteMovementTx(t, d, id); err != nil {
		t.Fatalf("حذف الترجيع يجب أن ينجح: %v", err)
	}
	if q, _ := sectionQty(d, 1, 1); q != 6000 {
		t.Fatalf("رصيد القسم بعد حذف الترجيع = %d والمتوقع 6000", q)
	}
	if itemBalance(t, d) != stockAfterReturn-2000 {
		t.Fatalf("رصيد المخزن بعد حذف الترجيع = %d", itemBalance(t, d))
	}
}

func TestDeletingOneOfTwoIssuesOnlyRemovesItsOwnQuantity(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, "return")
	receive(t, d, 10000)
	issue(t, d, 6000)
	issue(t, d, 1000)
	id := lastMovement(t, d, "out", 1)
	if err := deleteMovementTx(t, d, id); err != nil {
		t.Fatal(err)
	}
	if q, _ := sectionQty(d, 1, 1); q != 6000 {
		t.Fatalf("رصيد القسم = %d والمتوقع 6000 بعد حذف الصرف الثاني فقط", q)
	}
}

func TestSectionNeverGoesNegativeThroughDeletes(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, "return")
	receive(t, d, 10000)
	issue(t, d, 3000)
	id := lastMovement(t, d, "out", 1)
	if err := deleteMovementTx(t, d, id); err != nil {
		t.Fatal(err)
	}
	if q, _ := sectionQty(d, 1, 1); q < 0 {
		t.Fatalf("رصيد القسم سالب: %d", q)
	}
}
