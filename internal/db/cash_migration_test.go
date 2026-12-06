package db

import (
	"path/filepath"
	"strings"
	"testing"
)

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
	for _, tbl := range []string{"cash_corrections", "cash_closings", "cash_expenses", "cash_sessions"} {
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
	if err := m2.DB().QueryRow(`SELECT count(*) FROM sqlite_master WHERE type='table' AND name LIKE 'cash_%'`).Scan(&n); err != nil || n != 4 {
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
