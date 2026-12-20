package stock

import (
	"database/sql"
	"testing"
	"time"
)

// sectionDB تبني قاعدة المخزون الأساسية ثم تضيف جداول الأقسام.
func sectionDB(t *testing.T) *sql.DB {
	t.Helper()
	d := mutationDB(t)
	if _, err := d.Exec(`ALTER TABLE movements ADD COLUMN sub_type TEXT NOT NULL DEFAULT '';
		ALTER TABLE items ADD COLUMN returnable INTEGER NOT NULL DEFAULT 1;
		CREATE TABLE section_settings(department_id INTEGER PRIMARY KEY, mode TEXT NOT NULL DEFAULT 'none');
		CREATE TABLE section_stock(department_id INTEGER NOT NULL, item_id INTEGER NOT NULL, qty INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(department_id, item_id));
		CREATE TABLE section_postings(id INTEGER PRIMARY KEY, department_id INTEGER NOT NULL, item_id INTEGER NOT NULL, post_date TEXT NOT NULL, qty INTEGER NOT NULL, UNIQUE(department_id, item_id, post_date));`); err != nil {
		t.Fatal(err)
	}
	return d
}

func setMode(t *testing.T, d *sql.DB, mode string) {
	t.Helper()
	if _, err := d.Exec(`INSERT INTO section_settings(department_id, mode) VALUES(1, ?)`, mode); err != nil {
		t.Fatal(err)
	}
}

func sectionLeft(t *testing.T, d *sql.DB) int64 {
	t.Helper()
	var v int64
	if err := d.QueryRow(`SELECT COALESCE(SUM(qty),0) FROM section_stock WHERE department_id=1 AND item_id=1`).Scan(&v); err != nil {
		t.Fatal(err)
	}
	return v
}

func itemBalance(t *testing.T, d *sql.DB) int64 {
	t.Helper()
	var v int64
	if err := d.QueryRow(`SELECT balance FROM items WHERE id=1`).Scan(&v); err != nil {
		t.Fatal(err)
	}
	return v
}

// issue يحاكي الصرف للقسم بالطريقة التي تسلكها الخدمة: خصم من المخزن ثم تتبّع القسم.
func issue(t *testing.T, d *sql.DB, qty int64) {
	t.Helper()
	tx, _ := d.Begin()
	if _, err := Apply(tx, Entry{ItemID: 1, Delta: -qty, Type: TypeOut, DepartmentID: 1}); err != nil {
		t.Fatal(err)
	}
	if err := TrackIssue(tx, 1, 1, qty); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
}

func receive(t *testing.T, d *sql.DB, qty int64) {
	t.Helper()
	tx, _ := d.Begin()
	if _, err := Apply(tx, Entry{ItemID: 1, Delta: qty, Type: TypeIn}); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
}

// القيم متوقعة مسبقاً: الكمية بالغرام.
func TestSectionNoneIsDirectConsumption(t *testing.T) {
	d := sectionDB(t)
	defer d.Close()
	receive(t, d, 10000) // 10 كغ
	issue(t, d, 6000)    // قسم بلا إعداد = استهلاك مباشر
	if got := sectionLeft(t, d); got != 0 {
		t.Fatalf("القسم بلا إعداد لا يجب أن يحتفظ برصيد، والفعلي %d", got)
	}
	if got := itemBalance(t, d); got != 4000 {
		t.Fatalf("رصيد المخزن يجب أن يكون 4000، والفعلي %d", got)
	}
}

func TestReturnModeTracksAndReturns(t *testing.T) {
	d := sectionDB(t)
	defer d.Close()
	setMode(t, d, ModeReturn)
	receive(t, d, 10000) // 10 كغ
	issue(t, d, 6000)    // المطبخ يأخذ 6 كغ
	if got := sectionLeft(t, d); got != 6000 {
		t.Fatalf("المتبقي عند القسم يجب أن يكون 6000، والفعلي %d", got)
	}
	tx, _ := d.Begin()
	bal, err := Return(tx, 1, 1, 2000, "ربع دجاجة") // يرجع 2 كغ
	if err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if bal != 6000 || sectionLeft(t, d) != 4000 {
		t.Fatalf("بعد الترجيع: المخزن 6000 والقسم 4000، والفعلي %d و%d", bal, sectionLeft(t, d))
	}
}

func TestReturnRefusesMoreThanRemaining(t *testing.T) {
	d := sectionDB(t)
	defer d.Close()
	setMode(t, d, ModeReturn)
	receive(t, d, 10000)
	issue(t, d, 3000)
	tx, _ := d.Begin()
	defer tx.Rollback()
	if _, err := Return(tx, 1, 1, 3500, ""); err == nil {
		t.Fatal("ترجيع أكثر من المتبقي يجب أن يُرفض")
	}
}

func TestReturnRefusedInAutoAndNoneSections(t *testing.T) {
	for _, mode := range []string{ModeAuto, ModeNone} {
		d := sectionDB(t)
		setMode(t, d, mode)
		receive(t, d, 10000)
		tx, _ := d.Begin()
		if _, err := Return(tx, 1, 1, 1000, ""); err == nil {
			t.Errorf("القسم %s لا يسمح بالترجيع", mode)
		}
		tx.Rollback()
		d.Close()
	}
}

func TestNonReturnableItemIsNotTracked(t *testing.T) {
	d := sectionDB(t)
	defer d.Close()
	setMode(t, d, ModeReturn)
	if _, err := d.Exec(`UPDATE items SET returnable = 0 WHERE id = 1`); err != nil {
		t.Fatal(err)
	}
	receive(t, d, 10000)
	issue(t, d, 2000)
	if got := sectionLeft(t, d); got != 0 {
		t.Fatalf("الصنف غير القابل للترجيع لا يُتتبَّع، والفعلي %d", got)
	}
}

func TestAutoPostOnceAfterTimeAsConsumption(t *testing.T) {
	d := sectionDB(t)
	defer d.Close()
	setMode(t, d, ModeAuto)
	receive(t, d, 10000)
	issue(t, d, 5000)
	loc := time.Local
	before := time.Date(2026, 12, 18, 23, 0, 0, 0, loc)
	after := time.Date(2026, 12, 18, 23, 31, 0, 0, loc)

	tx, _ := d.Begin()
	n, err := AutoPost(tx, before, "23:30")
	if err != nil || n != 0 {
		t.Fatalf("قبل الوقت لا يجب أن يُرحَّل شيء: %d %v", n, err)
	}
	n, err = AutoPost(tx, after, "23:30")
	if err != nil || n != 1 {
		t.Fatalf("بعد الوقت يجب أن يُرحَّل سطر واحد: %d %v", n, err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if got := sectionLeft(t, d); got != 0 {
		t.Fatalf("بعد الترحيل يجب أن يصفر رصيد القسم، والفعلي %d", got)
	}
	var posted int64
	if err := d.QueryRow(`SELECT qty FROM section_postings`).Scan(&posted); err != nil || posted != 5000 {
		t.Fatalf("سجل الترحيل يجب أن يحمل 5000: %d %v", posted, err)
	}
}

func TestAutoPostDoesNotCreateStockMovement(t *testing.T) {
	d := sectionDB(t)
	defer d.Close()
	setMode(t, d, ModeAuto)
	receive(t, d, 10000)
	issue(t, d, 5000)
	var before int64
	d.QueryRow(`SELECT COUNT(*) FROM movements`).Scan(&before)
	tx, _ := d.Begin()
	if _, err := AutoPost(tx, time.Date(2026, 12, 18, 23, 31, 0, 0, time.Local), "23:30"); err != nil {
		t.Fatal(err)
	}
	tx.Commit()
	var after int64
	d.QueryRow(`SELECT COUNT(*) FROM movements`).Scan(&after)
	if before != after {
		t.Fatalf("الترحيل لا يُنشئ حركة مخزون، والعدد قبل %d وبعد %d", before, after)
	}
}

func TestAutoPostIsIdempotentAndAddsSameDay(t *testing.T) {
	d := sectionDB(t)
	defer d.Close()
	setMode(t, d, ModeAuto)
	receive(t, d, 10000)
	night := time.Date(2026, 12, 18, 23, 31, 0, 0, time.Local)
	issue(t, d, 5000)
	tx, _ := d.Begin()
	AutoPost(tx, night, "23:30")
	tx.Commit()
	// صرف جديد بعد الترحيل في اليوم نفسه يُرحَّل ويُضاف إلى سجل اليوم
	issue(t, d, 3000)
	tx, _ = d.Begin()
	n, _ := AutoPost(tx, night, "23:30")
	tx.Commit()
	if n != 1 {
		t.Fatalf("الصرف الجديد يجب أن يُرحَّل: %d", n)
	}
	var posted int64
	d.QueryRow(`SELECT qty FROM section_postings`).Scan(&posted)
	if posted != 8000 {
		t.Fatalf("سجل اليوم يجب أن يصبح 8000 بعد الإضافة، والفعلي %d", posted)
	}
	tx, _ = d.Begin()
	n, _ = AutoPost(tx, night, "23:30")
	tx.Commit()
	if n != 0 {
		t.Fatalf("لا شيء متبقٍّ، يجب ألا يُرحَّل شيء: %d", n)
	}
}

func TestAutoPostRejectsBadTime(t *testing.T) {
	d := sectionDB(t)
	defer d.Close()
	tx, _ := d.Begin()
	defer tx.Rollback()
	if _, err := AutoPost(tx, time.Now(), "11:30 PM"); err == nil {
		t.Fatal("وقت بصيغة غير HH:MM يجب أن يُرفض")
	}
}
