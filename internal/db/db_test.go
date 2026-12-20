package db

import (
	"path/filepath"
	"strings"
	"testing"
)

func TestV2MigrationPreservesFullMovementHistory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "old.db")
	d, err := open(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(schemaV1); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec("PRAGMA user_version = 1"); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO users(id,name) VALUES(1,'المستخدم')`); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO warehouses(id,name) VALUES(1,'مخزن')`); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO items(id,warehouse_id,name,base_unit,balance) VALUES(1,1,'سكر','كجم',5)`); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO item_units(item_id,name,factor) VALUES(1,'كجم',1)`); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO movements(user_id,item_id,warehouse_id,type,delta,balance_after,note) VALUES(1,1,1,'in',5,5,'قديم')`); err != nil {
		t.Fatal(err)
	}
	if err := d.Close(); err != nil {
		t.Fatal(err)
	}

	m, err := NewManager(path)
	if err != nil {
		t.Fatal(err)
	}
	defer m.Close()
	var count int
	if err := m.DB().QueryRow(`SELECT count(*) FROM movements`).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 1 {
		t.Fatalf("lost movement: %d", count)
	}
	var note string
	if err := m.DB().QueryRow(`SELECT note FROM movements`).Scan(&note); err != nil {
		t.Fatal(err)
	}
	if note != "قديم" {
		t.Fatalf("note=%q", note)
	}
}

// ترحيل قاعدة بإصدار 2 (قبل الصندوق) يجب أن يضيف جداول الصندوق دون المساس بالحركات.
func TestV3AddsCashTablesKeepingWarehouseData(t *testing.T) {
	path := filepath.Join(t.TempDir(), "v2.db")
	m, err := NewManager(path)
	if err != nil {
		t.Fatal(err)
	}
	d := m.DB()
	if _, err := d.Exec(`INSERT INTO warehouses(id,name) VALUES(1,'مخزن')`); err != nil {
		t.Fatal(err)
	}
	// نعيد القاعدة إلى إصدار 2 وكأنها قديمة
	for _, tbl := range []string{"cash_corrections", "cash_closings", "cash_expenses", "cash_sessions", "cash_customer_renames"} {
		if _, err := d.Exec(`DROP TABLE ` + tbl); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := d.Exec(`PRAGMA user_version = 2`); err != nil {
		t.Fatal(err)
	}
	m.Close()

	m2, err := NewManager(path)
	if err != nil {
		t.Fatal(err)
	}
	defer m2.Close()
	var n int
	// 7 جداول: الستة السابقة + cash_customer_renames (الترحيل 12)
	if err := m2.DB().QueryRow(`SELECT count(*) FROM sqlite_master WHERE type='table' AND name LIKE 'cash_%'`).Scan(&n); err != nil || n != 7 {
		t.Fatalf("جداول الصندوق: %d %v", n, err)
	}
	if err := m2.DB().QueryRow(`SELECT count(*) FROM warehouses`).Scan(&n); err != nil || n != 1 {
		t.Fatalf("فُقدت بيانات المخزن: %d %v", n, err)
	}
}

func TestCashDeleteBlocked(t *testing.T) {
	m, err := NewManager(filepath.Join(t.TempDir(), "c.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer m.Close()
	d := m.DB()
	if _, err := d.Exec(`INSERT INTO cash_sessions(status) VALUES ('open')`); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO cash_sessions(status) VALUES ('open')`); err == nil {
		t.Fatal("كان يجب منع جلستين مفتوحتين")
	}
	if _, err := d.Exec(`INSERT INTO cash_expenses(session_id, amount_minor, purpose) VALUES (1, 5000, 'ماء')`); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`DELETE FROM cash_expenses`); err == nil || !strings.Contains(err.Error(), "لا يمكن حذف") {
		t.Fatalf("كان يجب منع الحذف: %v", err)
	}
}
