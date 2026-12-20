package stock

import "testing"

// الترجيع من القسم يُعلَّم sub_type=return، ولا تُعلَّم بقية الحركات، ولا يتغير الرصيد بسبب التسمية.

func TestReturnMarksOnlyTheReturnMovement(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, "return")
	receive(t, d, 10000)
	issue(t, d, 6000)

	before := itemBalance(t, d)
	tx, err := d.Begin()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Return(tx, 1, 1, 2000, "ربع دجاجة"); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}

	if after := itemBalance(t, d); after != before+2000 {
		t.Fatalf("الرصيد يجب أن يرتفع 2000: قبل %d بعد %d", before, after)
	}

	var typ, sub string
	var delta int64
	if err := d.QueryRow(`SELECT type, sub_type, delta FROM movements WHERE id=(SELECT MAX(id) FROM movements)`).Scan(&typ, &sub, &delta); err != nil {
		t.Fatal(err)
	}
	if typ != "in" || sub != "return" || delta != 2000 {
		t.Fatalf("آخر حركة يجب أن تكون in/return/2000 والفعلي %s/%s/%d", typ, sub, delta)
	}

	var returns int
	if err := d.QueryRow(`SELECT COUNT(*) FROM movements WHERE sub_type='return'`).Scan(&returns); err != nil {
		t.Fatal(err)
	}
	if returns != 1 {
		t.Fatalf("يجب أن يوجد ترجيع واحد مُعلَّم فقط، والعدد %d", returns)
	}
}

func TestRejectedReturnMarksNothing(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, "return")
	receive(t, d, 10000)
	issue(t, d, 1000)

	tx, err := d.Begin()
	if err != nil {
		t.Fatal(err)
	}
	// أكثر من المتبقي عند القسم: يجب أن يُرفض ولا يُعلَّم شيء
	if _, err := Return(tx, 1, 1, 999999, ""); err == nil {
		t.Fatal("الترجيع الزائد يجب أن يُرفض")
	}
	tx.Rollback()

	var returns int
	if err := d.QueryRow(`SELECT COUNT(*) FROM movements WHERE sub_type='return'`).Scan(&returns); err != nil {
		t.Fatal(err)
	}
	if returns != 0 {
		t.Fatalf("ترجيع مرفوض لا يجب أن يُعلَّم: %d", returns)
	}
}
