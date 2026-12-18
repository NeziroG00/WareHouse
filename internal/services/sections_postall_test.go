package services

import (
	"database/sql"
	"testing"

	"warehouse-app/internal/stock"
)

// اختبارات ترحيل الكل مستقلة بذاتها: لا تعتمد على ملفات اختبار أخرى.

func paReceive(t *testing.T, d *sql.DB, item, qty int64) {
	t.Helper()
	tx, _ := d.Begin()
	if _, err := stock.Apply(tx, stock.Entry{ItemID: item, Delta: qty, Type: stock.TypeIn}); err != nil {
		t.Fatal(err)
	}
	tx.Commit()
}

func paIssue(t *testing.T, d *sql.DB, item, dept, qty int64) {
	t.Helper()
	tx, _ := d.Begin()
	if _, err := stock.Apply(tx, stock.Entry{ItemID: item, Delta: -qty, Type: stock.TypeOut, DepartmentID: dept}); err != nil {
		t.Fatal(err)
	}
	if err := stock.TrackIssue(tx, item, dept, qty); err != nil {
		t.Fatal(err)
	}
	tx.Commit()
}

func paLeft(t *testing.T, d *sql.DB, dept, item int64) int64 {
	t.Helper()
	var v int64
	if err := d.QueryRow(`SELECT COALESCE((SELECT qty FROM section_stock WHERE department_id=? AND item_id=?),0)`, dept, item).Scan(&v); err != nil {
		t.Fatal(err)
	}
	return v
}

// ترحيل الكل: يرحّل كل المتبقي عند أقسام الترجيع والترحيل مرة واحدة، ولا يمس الاستهلاك المباشر، ولا يُنشئ حركات.
func TestPostAllPostsEverythingRemainingOnce(t *testing.T) {
	m, svc, dept1, item1 := sectionsFixture(t)
	defer m.Close()
	d := m.DB()
	if _, err := d.Exec(`INSERT INTO departments(id,name) VALUES(2,'بوفية'),(3,'بار'); INSERT INTO items(id,warehouse_id,name,base_unit,balance) VALUES(2,1,'بيض','بيضة',0)`); err != nil {
		t.Fatal(err)
	}
	dept2, dept3, item2 := int64(2), int64(3), int64(2)
	svc.SetMode(dept1, stock.ModeReturn)
	svc.SetMode(dept2, stock.ModeNone)
	svc.SetMode(dept3, stock.ModeAuto)
	paReceive(t, d, item1, 10000)
	paReceive(t, d, item2, 100)
	paIssue(t, d, item1, dept1, 1000)
	paIssue(t, d, item2, dept3, 5)
	paIssue(t, d, item2, dept2, 10)

	prev, err := svc.PostPreview()
	if err != nil || len(prev) != 2 {
		t.Fatalf("المعاينة يجب أن تعرض قسمين فقط (الترجيع والترحيل): %+v %v", prev, err)
	}
	for _, r := range prev {
		if r.Department == "بوفية" {
			t.Fatal("الاستهلاك المباشر لا يظهر في المعاينة")
		}
	}

	var before, after int64
	d.QueryRow(`SELECT COUNT(*) FROM movements`).Scan(&before)
	n, err := svc.PostAllNow()
	if err != nil || n != 2 {
		t.Fatalf("يجب أن يُرحَّل سطران: %d %v", n, err)
	}
	d.QueryRow(`SELECT COUNT(*) FROM movements`).Scan(&after)
	if before != after {
		t.Fatalf("الترحيل لا يُنشئ حركات، والعدد قبل %d وبعد %d", before, after)
	}
	if left := paLeft(t, d, dept1, item1); left != 0 {
		t.Fatalf("متبقي المطبخ يجب أن يصفر، والفعلي %d", left)
	}
	if n2, _ := svc.PostAllNow(); n2 != 0 {
		t.Fatalf("الضغط الثاني لا يرحّل شيئاً: %d", n2)
	}
	if _, err := svc.Return(dept1, item1, 1, ""); err == nil {
		t.Error("بعد الترحيل لا يوجد متبقٍّ للترجيع")
	}
	if p2, _ := svc.PostPreview(); len(p2) != 0 {
		t.Fatalf("المعاينة بعد الترحيل فارغة: %+v", p2)
	}
}

func TestPostAllWithNothingRemainingIsHarmless(t *testing.T) {
	m, svc, _, _ := sectionsFixture(t)
	defer m.Close()
	if n, err := svc.PostAllNow(); err != nil || n != 0 {
		t.Fatalf("لا متبقي يعني لا ترحيل: %d %v", n, err)
	}
	if p, err := svc.PostPreview(); err != nil || len(p) != 0 {
		t.Fatalf("المعاينة فارغة: %+v %v", p, err)
	}
}
