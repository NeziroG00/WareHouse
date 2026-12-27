package stock

import "testing"

// الترجيع من القسم حركة نهائية: لا يقبل التصحيح، ويبقى الرصيد كما هو عند الرفض.

func TestReturnMovementCannotBeCorrected(t *testing.T) {
	d := sectionDB(t)
	defer d.Close()
	setMode(t, d, ModeReturn)
	receive(t, d, 10000)
	issue(t, d, 6000)
	tx, _ := d.Begin()
	if _, err := Return(tx, 1, 1, 2000, "ربع دجاجة"); err != nil {
		tx.Rollback()
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	stockBefore := itemBalance(t, d)
	sectionBefore, _ := sectionQty(d, 1, 1)

	id := lastMovement(t, d, "in", 1)
	tx, _ = d.Begin()
	err := CorrectMovement(tx, id)
	tx.Rollback()
	if err != ErrReturnNotCorrectable {
		t.Fatalf("تصحيح الترجيع يجب أن يُرفض بـErrReturnNotCorrectable، والفعلي %v", err)
	}
	if itemBalance(t, d) != stockBefore {
		t.Fatal("رصيد المخزن تغيّر رغم الرفض")
	}
	if q, _ := sectionQty(d, 1, 1); q != sectionBefore {
		t.Fatalf("رصيد القسم تغيّر رغم الرفض: %d", q)
	}
}

func TestIssueStillCorrectableAfterReturnRule(t *testing.T) {
	d := sectionDB(t)
	defer d.Close()
	setMode(t, d, ModeReturn)
	receive(t, d, 10000)
	issue(t, d, 6000)
	id := lastMovement(t, d, "out", 1)
	tx, _ := d.Begin()
	if err := CorrectMovement(tx, id); err != nil {
		tx.Rollback()
		t.Fatalf("تصحيح الصرف يجب أن يبقى مسموحاً: %v", err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
}
