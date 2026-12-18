package services

import (
	"testing"

	"warehouse-app/internal/stock"
)

// الصرف 6 كغ ثم ترجيع 2 كغ = استهلاك القسم 4 كغ (4000 غرام)، والمتبقي عند القسم يظهر في لوحة التحكم.
func TestConsumptionNetsReturnsAndDashboardCounts(t *testing.T) {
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
	if _, err := svc.Return(dept, item, 2000, "ربع دجاجة"); err != nil {
		t.Fatal(err)
	}

	rep, err := NewReportService(m).Get(ReportFilter{})
	if err != nil {
		t.Fatal(err)
	}
	if len(rep.Consumption) != 1 || rep.Consumption[0].Total != 4000 {
		t.Fatalf("الاستهلاك الصافي يجب أن يكون 4000 غرام: %+v", rep.Consumption)
	}

	dash, err := NewDashboardService(m).Get()
	if err != nil {
		t.Fatal(err)
	}
	if dash.SectionPending != 1 {
		t.Fatalf("عدد الأصناف المتبقية عند الأقسام يجب أن يكون 1: %d", dash.SectionPending)
	}
}

// سجل الترجيع يعرض الترجيعة الأخيرة بقسمها وكميتها.
func TestReturnHistoryShowsLastReturn(t *testing.T) {
	m, svc, dept, item := sectionsFixture(t)
	defer m.Close()
	if err := svc.SetMode(dept, stock.ModeReturn); err != nil {
		t.Fatal(err)
	}
	tx, _ := m.DB().Begin()
	stock.Apply(tx, stock.Entry{ItemID: item, Delta: 10000, Type: stock.TypeIn})
	stock.Apply(tx, stock.Entry{ItemID: item, Delta: -6000, Type: stock.TypeOut, DepartmentID: dept})
	stock.TrackIssue(tx, item, dept, 6000)
	tx.Commit()
	if _, err := svc.Return(dept, item, 2000, "ربع دجاجة"); err != nil {
		t.Fatal(err)
	}
	hist, err := svc.ReturnHistory(10)
	if err != nil {
		t.Fatal(err)
	}
	if len(hist) != 1 || hist[0].Qty != 2000 || hist[0].Department != "مطبخ" || hist[0].ItemName != "دجاج" {
		t.Fatalf("سجل الترجيع يجب أن يحوي الترجيعة الأخيرة: %+v", hist)
	}
}
