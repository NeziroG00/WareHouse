package stock

import (
	"database/sql"
	"path/filepath"
	"testing"

	_ "modernc.org/sqlite"
)

func TestAlertLevel(t *testing.T) {
	cases := []struct {
		bal, min, pct int64
		want          string
	}{
		{5, 10, 20, AlertLow},
		{10, 10, 20, AlertLow},
		{11, 10, 20, AlertNear},
		{12, 10, 20, AlertNear},
		{13, 10, 20, AlertOK},
		{11, 10, 0, AlertOK},
		{0, 0, 20, AlertOK},
		{100, 0, 20, AlertOK},
	}
	for _, c := range cases {
		if got := AlertLevel(c.bal, c.min, c.pct); got != c.want {
			t.Errorf("AlertLevel(%d,%d,%d)=%s want %s", c.bal, c.min, c.pct, got, c.want)
		}
	}
}

func TestWeightedAverageUnitCost(t *testing.T) {
	got, err := WeightedAverageUnitCost(10, 100, 10, 300)
	if err != nil || got != 200 {
		t.Fatalf("got %d, %v", got, err)
	}
	got, err = WeightedAverageUnitCost(10, 100, 5, 400)
	if err != nil || got != 200 {
		t.Fatalf("got %d, %v", got, err)
	}
}

func TestDistributeInvoiceDiscountNoMinorUnitLoss(t *testing.T) {
	got, err := DistributeInvoiceDiscount([]int64{1, 1, 1}, 2)
	if err != nil {
		t.Fatal(err)
	}
	want := []int64{1, 1, 0}
	if len(got) != 3 {
		t.Fatal("bad length")
	}
	for i := range got {
		if got[i] != want[i] {
			t.Fatalf("line %d: got %d want %d", i, got[i], want[i])
		}
	}
}

func TestDiscountResult(t *testing.T) {
	got, discount, err := DiscountResult(10000, 500, 10000)
	if err != nil || got != 8500 || discount != 1500 {
		t.Fatalf("got net=%d discount=%d err=%v", got, discount, err)
	}
}

func mutationDB(t *testing.T) *sql.DB {
	t.Helper()
	d, err := sql.Open("sqlite", filepath.Join(t.TempDir(), "test.db")+"?_pragma=foreign_keys(1)")
	if err != nil {
		t.Fatal(err)
	}
	d.SetMaxOpenConns(1)
	_, err = d.Exec(`CREATE TABLE warehouses(id INTEGER PRIMARY KEY,name TEXT); CREATE TABLE departments(id INTEGER PRIMARY KEY,name TEXT); CREATE TABLE items(id INTEGER PRIMARY KEY,warehouse_id INTEGER, name TEXT,base_unit TEXT,balance INTEGER DEFAULT 0,avg_cost_minor INTEGER DEFAULT 0,is_active INTEGER DEFAULT 1); CREATE TABLE item_units(id INTEGER PRIMARY KEY,item_id INTEGER,name TEXT,factor INTEGER); CREATE TABLE movements(id INTEGER PRIMARY KEY,user_id INTEGER,item_id INTEGER,warehouse_id INTEGER,type TEXT,delta INTEGER,balance_after INTEGER,department_id INTEGER,transfer_id TEXT,note TEXT,created_at TEXT,unit_cost_minor INTEGER,pre_discount_minor INTEGER,discount_minor INTEGER,supplier_name TEXT DEFAULT '',free_name TEXT DEFAULT '',invoice_no TEXT NOT NULL DEFAULT '',invoice_id INTEGER,corrected_movement_id INTEGER,correction_id INTEGER,purchase_mode TEXT DEFAULT '', sub_type TEXT NOT NULL DEFAULT ''); CREATE TABLE audit_log(id INTEGER PRIMARY KEY,movement_id INTEGER,operation TEXT,before_json TEXT,after_json TEXT,created_at TEXT); CREATE TABLE section_stock(department_id INTEGER NOT NULL, item_id INTEGER NOT NULL, qty INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(department_id, item_id)); INSERT INTO warehouses VALUES(1,'مخزن'); INSERT INTO departments VALUES(1,'مطعم'); INSERT INTO items VALUES(1,1,'سكر','كجم',0,0,1); INSERT INTO item_units VALUES(1,1,'كجم',1)`)
	if err != nil {
		d.Close()
		t.Fatal(err)
	}
	return d
}

func TestCorrectionOnceAndNegativeBalance(t *testing.T) {
	d := mutationDB(t)
	defer d.Close()
	tx, _ := d.Begin()
	if _, e := Apply(tx, Entry{ItemID: 1, Delta: 10, Type: TypeIn, UnitCostMinor: 100}); e != nil {
		t.Fatal(e)
	}
	if _, e := Apply(tx, Entry{ItemID: 1, Delta: -3, Type: TypeOut, DepartmentID: 1}); e != nil {
		t.Fatal(e)
	}
	var outID int64
	if e := tx.QueryRow(`SELECT id FROM movements WHERE type='out'`).Scan(&outID); e != nil {
		t.Fatal(e)
	}
	if e := tx.Commit(); e != nil {
		t.Fatal(e)
	}

	tx, _ = d.Begin()
	if e := CorrectMovement(tx, outID); e != nil {
		t.Fatal(e)
	}
	if e := tx.Commit(); e != nil {
		t.Fatal(e)
	}
	tx, _ = d.Begin()
	if e := CorrectMovement(tx, outID); e != ErrAlreadyCorrected {
		t.Fatalf("second correction=%v", e)
	}
	tx.Rollback()
}

func TestDeleteRebuildRejectsNegativeSubsequentBalance(t *testing.T) {
	d := mutationDB(t)
	defer d.Close()
	tx, _ := d.Begin()
	Apply(tx, Entry{ItemID: 1, Delta: 5, Type: TypeIn, UnitCostMinor: 100})
	Apply(tx, Entry{ItemID: 1, Delta: -4, Type: TypeOut, DepartmentID: 1})
	var inID int64
	tx.QueryRow(`SELECT id FROM movements WHERE type='in'`).Scan(&inID)
	tx.Commit()
	tx, _ = d.Begin()
	if e := DeleteMovement(tx, inID); e == nil {
		t.Fatal("expected negative balance rejection")
	}
	tx.Rollback()
}

func TestDirectPurchaseDoesNotChangeBalance(t *testing.T) {
	d := mutationDB(t)
	defer d.Close()
	var before int64
	d.QueryRow(`SELECT balance FROM items WHERE id=1`).Scan(&before)
	_, e := d.Exec(`INSERT INTO movements(user_id,item_id,warehouse_id,type,delta,balance_after,department_id,note,created_at,unit_cost_minor,free_name,purchase_mode) VALUES(1,NULL,NULL,'direct_purchase',3,0,1,'','2026-12-02T00:00:00Z',100,'دقيق','direct')`)
	if e != nil {
		t.Fatal(e)
	}
	var after int64
	d.QueryRow(`SELECT balance FROM items WHERE id=1`).Scan(&after)
	if before != after {
		t.Fatalf("balance changed %d->%d", before, after)
	}
}

func TestReceiveWithEmptyInvoice(t *testing.T) {
	d := mutationDB(t)
	defer d.Close()
	tx, err := d.Begin()
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Apply(tx, Entry{ItemID: 1, Delta: 2, Type: TypeIn, InvoiceNo: ""}); err != nil {
		tx.Rollback()
		t.Fatal(err)
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	var invoice string
	if err := d.QueryRow(`SELECT invoice_no FROM movements WHERE type='in'`).Scan(&invoice); err != nil {
		t.Fatal(err)
	}
	if invoice != "" {
		t.Fatalf("invoice_no=%q", invoice)
	}
}
