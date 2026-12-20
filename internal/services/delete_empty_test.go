package services

import (
	"path/filepath"
	"testing"
	"time"

	"warehouse-app/internal/db"
	"warehouse-app/internal/stock"
)

// قاعدة اختبار: مستودع 1، قسم 1، صنف 1 رصيده صفر.
func deleteFixture(t *testing.T) *db.Manager {
	t.Helper()
	m, err := db.NewManager(filepath.Join(t.TempDir(), "del.db"))
	if err != nil {
		t.Fatal(err)
	}
	// الوضع الإداري مفعّل افتراضياً في الاختبارات، ويُعطَّل في اختبار الرفض.
	a := NewAdminService(m)
	a.mu.Lock()
	a.active = true
	a.activatedAt = time.Now()
	a.mu.Unlock()
	if _, err := m.DB().Exec(`INSERT INTO warehouses(id,name) VALUES(1,'مخزن'),(2,'فارغ');
		INSERT INTO departments(id,name) VALUES(1,'مطبخ'),(2,'بوفية فارغة');
		INSERT INTO items(id,warehouse_id,name,base_unit,balance) VALUES(1,1,'دجاج','غرام',0),(2,1,'فول','غرام',0)`); err != nil {
		t.Fatal(err)
	}
	return m
}

func countWhere(t *testing.T, m *db.Manager, q string, args ...any) int64 {
	t.Helper()
	var n int64
	if err := m.DB().QueryRow(q, args...).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// 1) صنف فارغ يُحذف فعلاً، مع وحداته.
func TestDeleteEmptyItemSucceeds(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	if err := NewItemService(m).DeleteEmpty(2); err != nil {
		t.Fatalf("الصنف الفارغ يجب أن يُحذف: %v", err)
	}
	if countWhere(t, m, `SELECT COUNT(*) FROM items WHERE id=2`) != 0 {
		t.Fatal("الصنف يجب أن يختفي من الجدول")
	}
}

// 2) صنف له حركة مرفوض حتى لو رصيده صفر الآن.
func TestDeleteItemWithHistoryRefused(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	tx, _ := m.DB().Begin()
	stock.Apply(tx, stock.Entry{ItemID: 1, Delta: 500, Type: stock.TypeIn})
	stock.Apply(tx, stock.Entry{ItemID: 1, Delta: -500, Type: stock.TypeOut})
	tx.Commit()
	if err := NewItemService(m).DeleteEmpty(1); err == nil {
		t.Fatal("صنف له تاريخ حركات يجب ألا يُحذف")
	}
	if countWhere(t, m, `SELECT COUNT(*) FROM items WHERE id=1`) != 1 {
		t.Fatal("الصنف يجب أن يبقى")
	}
}

// 3) صنف رصيده غير صفر مرفوض.
func TestDeleteItemWithBalanceRefused(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	tx, _ := m.DB().Begin()
	stock.Apply(tx, stock.Entry{ItemID: 1, Delta: 300, Type: stock.TypeIn})
	tx.Commit()
	if err := NewItemService(m).DeleteEmpty(1); err == nil {
		t.Fatal("صنف رصيده 300 يجب ألا يُحذف")
	}
}

// 4) صنف عند قسم متبقٍّ منه مرفوض، أما صفوف الصفر فتُحذف مع الصنف.
func TestDeleteItemWithRemainderAtSectionRefused(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	if _, err := m.DB().Exec(`INSERT INTO section_stock(department_id,item_id,qty) VALUES(1,2,40)`); err != nil {
		t.Fatal(err)
	}
	if err := NewItemService(m).DeleteEmpty(2); err == nil {
		t.Fatal("صنف متبقٍّ عند قسم يجب ألا يُحذف")
	}
}

// 5) صفوف رصيد أقسام صفرية لا تمنع الحذف.
func TestDeleteItemWithZeroSectionRowsSucceeds(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	if _, err := m.DB().Exec(`INSERT INTO section_stock(department_id,item_id,qty) VALUES(1,2,0)`); err != nil {
		t.Fatal(err)
	}
	if err := NewItemService(m).DeleteEmpty(2); err != nil {
		t.Fatalf("صفوف الصفر لا تمنع الحذف: %v", err)
	}
	if countWhere(t, m, `SELECT COUNT(*) FROM section_stock WHERE item_id=2`) != 0 {
		t.Fatal("صفوف الصفر يجب أن تُحذف مع الصنف")
	}
}

// 6) مستودع فارغ يُحذف، ومستودع فيه صنف مرفوض.
func TestDeleteWarehouseRules(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	ws := NewWarehouseService(m)
	if err := ws.DeleteEmpty(2); err != nil {
		t.Fatalf("المستودع الفارغ يجب أن يُحذف: %v", err)
	}
	if err := ws.DeleteEmpty(1); err == nil {
		t.Fatal("مستودع فيه أصناف يجب ألا يُحذف")
	}
}

// 7) قسم فارغ يُحذف، وقسم له حركة مرفوض.
func TestDeleteDepartmentRules(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	ds := NewDepartmentService(m)
	if err := ds.DeleteEmpty(2); err != nil {
		t.Fatalf("القسم الفارغ يجب أن يُحذف: %v", err)
	}
	tx, _ := m.DB().Begin()
	stock.Apply(tx, stock.Entry{ItemID: 1, Delta: 100, Type: stock.TypeIn})
	stock.Apply(tx, stock.Entry{ItemID: 1, Delta: -100, Type: stock.TypeOut, DepartmentID: 1})
	tx.Commit()
	if err := ds.DeleteEmpty(1); err == nil {
		t.Fatal("قسم له حركة يجب ألا يُحذف")
	}
}

// 8) قسم عنده رصيد متبقٍّ مرفوض، ومعرّف غير موجود مرفوض.
func TestDeleteDepartmentRemainderAndUnknown(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	if _, err := m.DB().Exec(`INSERT INTO section_stock(department_id,item_id,qty) VALUES(1,1,25)`); err != nil {
		t.Fatal(err)
	}
	ds := NewDepartmentService(m)
	if err := ds.DeleteEmpty(1); err == nil {
		t.Fatal("قسم عنده متبقٍّ يجب ألا يُحذف")
	}
	if err := ds.DeleteEmpty(999); err == nil {
		t.Fatal("قسم غير موجود يجب أن يُرفض")
	}
	if err := NewItemService(m).DeleteEmpty(999); err == nil {
		t.Fatal("صنف غير موجود يجب أن يُرفض")
	}
}

// بدون الوضع الإداري لا يُنفَّذ أي حذف نهائي، حتى لو كان العنصر فارغاً.
func TestDeleteRequiresAdminMode(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	adminGuard.mu.Lock()
	adminGuard.active = false
	adminGuard.mu.Unlock()
	if err := NewItemService(m).DeleteEmpty(2); err == nil {
		t.Fatal("الحذف بدون الوضع الإداري يجب أن يُرفض")
	}
	if err := NewWarehouseService(m).DeleteEmpty(2); err == nil {
		t.Fatal("حذف المستودع بدون الوضع الإداري يجب أن يُرفض")
	}
	if err := NewDepartmentService(m).DeleteEmpty(2); err == nil {
		t.Fatal("حذف القسم بدون الوضع الإداري يجب أن يُرفض")
	}
	if countWhere(t, m, `SELECT COUNT(*) FROM items WHERE id=2`) != 1 {
		t.Fatal("الصنف يجب أن يبقى")
	}
}
