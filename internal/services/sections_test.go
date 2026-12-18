package services

import (
	"path/filepath"
	"testing"
	"time"

	"warehouse-app/internal/db"
	"warehouse-app/internal/stock"
)

// القيم متوقعة مسبقاً، والكمية بالغرام (10 كغ = 10000).
func sectionsFixture(t *testing.T) (*db.Manager, *SectionService, int64, int64) {
	t.Helper()
	m, err := db.NewManager(filepath.Join(t.TempDir(), "sec.db"))
	if err != nil {
		t.Fatal(err)
	}
	d := m.DB()
	if _, err := d.Exec(`INSERT INTO warehouses(id,name) VALUES(1,'مخزن'); INSERT INTO departments(id,name) VALUES(1,'مطبخ');
		INSERT INTO items(id,warehouse_id,name,base_unit,balance) VALUES(1,1,'دجاج','غرام',0)`); err != nil {
		t.Fatal(err)
	}
	return m, NewSectionService(m), 1, 1
}

func TestSetModeRejectsUnknownAndMissingDepartment(t *testing.T) {
	m, svc, dept, _ := sectionsFixture(t)
	defer m.Close()
	if err := svc.SetMode(dept, "weird"); err == nil {
		t.Error("طريقة غير معروفة يجب أن تُرفض")
	}
	if err := svc.SetMode(999, stock.ModeReturn); err == nil {
		t.Error("قسم غير موجود يجب أن يُرفض")
	}
	if err := svc.SetMode(dept, stock.ModeReturn); err != nil {
		t.Fatalf("طريقة صحيحة يجب أن تُقبل: %v", err)
	}
	cfg, _ := svc.Config()
	if cfg.Departments[0].Mode != stock.ModeReturn {
		t.Fatalf("الطريقة المحفوظة يجب أن تكون return والفعلي %s", cfg.Departments[0].Mode)
	}
}

func TestSetPostTimeValidatesAndDefaults(t *testing.T) {
	m, svc, _, _ := sectionsFixture(t)
	defer m.Close()
	cfg, _ := svc.Config()
	if cfg.PostTime != "23:30" {
		t.Fatalf("الوقت الافتراضي 23:30 والفعلي %s", cfg.PostTime)
	}
	if err := svc.SetPostTime("11:30 PM"); err == nil {
		t.Error("صيغة غير HH:MM يجب أن تُرفض")
	}
	if err := svc.SetPostTime("22:15"); err != nil {
		t.Fatal(err)
	}
	cfg, _ = svc.Config()
	if cfg.PostTime != "22:15" {
		t.Fatalf("الوقت المحفوظ 22:15 والفعلي %s", cfg.PostTime)
	}
}

func TestReturnAndAutoPostThroughService(t *testing.T) {
	m, svc, dept, item := sectionsFixture(t)
	defer m.Close()
	if err := svc.SetMode(dept, stock.ModeReturn); err != nil {
		t.Fatal(err)
	}
	d := m.DB()
	tx, _ := d.Begin()
	stock.Apply(tx, stock.Entry{ItemID: item, Delta: 10000, Type: stock.TypeIn})
	stock.Apply(tx, stock.Entry{ItemID: item, Delta: -6000, Type: stock.TypeOut, DepartmentID: dept})
	stock.TrackIssue(tx, item, dept, 6000)
	tx.Commit()

	bal, err := svc.Return(dept, item, 2000, "ربع دجاجة")
	if err != nil || bal != 6000 {
		t.Fatalf("بعد ترجيع 2000 يجب أن يصبح المخزن 6000: %d %v", bal, err)
	}
	lines, _ := svc.Stock(dept)
	if len(lines) != 1 || lines[0].Qty != 4000 || lines[0].BaseUnit != "غرام" {
		t.Fatalf("المتبقي عند القسم يجب أن يكون 4000 غرام: %+v", lines)
	}
	if _, err := svc.Return(dept, item, 9000, ""); err == nil {
		t.Error("ترجيع أكثر من المتبقي يجب أن يُرفض")
	}
}

func TestRunAutoPostOnlyForAutoSectionsAfterTime(t *testing.T) {
	m, svc, dept, item := sectionsFixture(t)
	defer m.Close()
	if err := svc.SetMode(dept, stock.ModeAuto); err != nil {
		t.Fatal(err)
	}
	d := m.DB()
	tx, _ := d.Begin()
	stock.Apply(tx, stock.Entry{ItemID: item, Delta: 10000, Type: stock.TypeIn})
	stock.Apply(tx, stock.Entry{ItemID: item, Delta: -5000, Type: stock.TypeOut, DepartmentID: dept})
	stock.TrackIssue(tx, item, dept, 5000)
	tx.Commit()

	day := time.Date(2026, 12, 18, 0, 0, 0, 0, time.Local)
	if n, err := svc.RunAutoPost(day.Add(23 * time.Hour)); err != nil || n != 0 {
		t.Fatalf("قبل 23:30 لا يُرحَّل شيء: %d %v", n, err)
	}
	if n, err := svc.RunAutoPost(day.Add(23*time.Hour + 31*time.Minute)); err != nil || n != 1 {
		t.Fatalf("بعد 23:30 يُرحَّل سطر واحد: %d %v", n, err)
	}
	lines, _ := svc.Stock(dept)
	if len(lines) != 0 {
		t.Fatalf("بعد الترحيل لا يبقى متبقٍّ: %+v", lines)
	}
}
