package services

import (
	"testing"

	"warehouse-app/internal/stock"
)

// ترحيل الكل: يرحّل كل المتبقي عند أقسام الترجيع والترحيل، ولا يمس الاستهلاك المباشر، ولا يُنشئ حركات.
func TestPostAllPostsEverythingRemainingOnce(t *testing.T) {
	m, svc, dept1, item1 := sectionsFixture(t)
	defer m.Close()
	dept2, item2 := ctAddDeptAndItem(t, svc)
	d := m.DB()
	if _, err := d.Exec(`INSERT INTO departments(id,name) VALUES(3,'بار')`); err != nil {
		t.Fatal(err)
	}
	svc.SetMode(dept1, stock.ModeReturn)
	svc.SetMode(dept2, stock.ModeNone)
	svc.SetMode(3, stock.ModeAuto)
	ctReceive(t, d, item1, 10000)
	ctReceive(t, d, item2, 100)
	ctIssue(t, d, item1, dept1, 1000)
	ctIssue(t, d, item2, 3, 5)
	ctIssue(t, d, item2, dept2, 10)

	prev, err := svc.PostPreview()
	if err != nil || len(prev) != 2 {
		t.Fatalf("المعاينة يجب أن تعرض قسمين فقط (الترجيع والترحيل): %+v %v", prev, err)
	}
	for _, r := range prev {
		if r.Department == "بوفية" {
			t.Fatal("الاستهلاك المباشر لا يظهر في المعاينة")
		}
	}

	var before int64
	d.QueryRow(`SELECT COUNT(*) FROM movements`).Scan(&before)
	n, err := svc.PostAllNow()
	if err != nil || n != 2 {
		t.Fatalf("يجب أن يُرحَّل سطران: %d %v", n, err)
	}
	var after int64
	d.QueryRow(`SELECT COUNT(*) FROM movements`).Scan(&after)
	if before != after {
		t.Fatalf("الترحيل لا يُنشئ حركات، والعدد قبل %d وبعد %d", before, after)
	}
	if left := ctLeft(t, d, dept1, item1); left != 0 {
		t.Fatalf("متبقي مطبخ يجب أن يصفر، والفعلي %d", left)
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
