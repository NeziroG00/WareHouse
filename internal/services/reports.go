package services

import (
	"errors"
	"fmt"
	"strings"

	"warehouse-app/internal/db"
	"warehouse-app/internal/stock"
	"warehouse-app/internal/units"
)

// ---------- لوحة التحكم ----------

type DashboardDTO struct {
	Low             []ItemDTO     `json:"low"`  // عجز
	Near            []ItemDTO     `json:"near"` // قارب على النفاد
	ItemCount       int64         `json:"itemCount"`
	WarehouseCount  int64         `json:"warehouseCount"`
	DepartmentCount int64         `json:"departmentCount"`
	Recent          []MovementDTO `json:"recent"`
	// عدد الأصناف المتبقية عند الأقسام ولم تُستهلك بعد (تنبيه)
	SectionPending int64 `json:"sectionPending"`
}

type DashboardService struct{ base }

func NewDashboardService(m *db.Manager) *DashboardService { return &DashboardService{base{m}} }

func (s *DashboardService) Get() (*DashboardDTO, error) {
	d := s.m.DB()
	out := &DashboardDTO{Low: []ItemDTO{}, Near: []ItemDTO{}}

	items, err := queryItems(d, "i.is_active = 1 AND w.is_active = 1")
	if err != nil {
		return nil, err
	}
	out.ItemCount = int64(len(items))
	for _, it := range items {
		switch it.Alert {
		case "low":
			out.Low = append(out.Low, it)
		case "near":
			out.Near = append(out.Near, it)
		}
	}
	if err := d.QueryRow(`SELECT count(*) FROM warehouses WHERE is_active = 1`).Scan(&out.WarehouseCount); err != nil {
		return nil, err
	}
	if err := d.QueryRow(`SELECT count(*) FROM departments WHERE is_active = 1`).Scan(&out.DepartmentCount); err != nil {
		return nil, err
	}
	page, err := listMovements(d, MovementFilter{Limit: 8})
	if err != nil {
		return nil, err
	}
	out.Recent = page.Rows
	if err := d.QueryRow(`SELECT COUNT(*) FROM section_stock s JOIN departments dp ON dp.id = s.department_id
		WHERE s.qty > 0 AND dp.is_active = 1`).Scan(&out.SectionPending); err != nil {
		return nil, err
	}
	return out, nil
}

// ---------- الجرد ----------

type CountLine struct {
	ItemID int64  `json:"itemId"`
	Qty    string `json:"qty"` // الكمية الفعلية؛ فارغة = لم يتغير شيء (تُتجاهل)
	UnitID int64  `json:"unitId"`
}

type CountInput struct {
	WarehouseID int64       `json:"warehouseId"`
	Note        string      `json:"note"`
	Lines       []CountLine `json:"lines"`
}

type CountResult struct {
	Adjusted  int `json:"adjusted"`  // أصناف سُجّلت لها تسوية
	Unchanged int `json:"unchanged"` // أصناف أُدخلت كميتها وطابقت الرصيد
}

type InventoryService struct{ base }

func NewInventoryService(m *db.Manager) *InventoryService { return &InventoryService{base{m}} }

// Apply يسجّل تسوية جرد للأصناف التي تغيّرت كميتها فقط، في معاملة واحدة.
func (s *InventoryService) Apply(in CountInput) (*CountResult, error) {
	tx, err := s.m.DB().Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	note := strings.TrimSpace(in.Note)
	if note == "" {
		note = "تسوية جرد"
	}
	res := &CountResult{}
	for _, l := range in.Lines {
		if strings.TrimSpace(l.Qty) == "" {
			continue
		}
		it, err := stock.GetItem(tx, l.ItemID)
		if err != nil {
			return nil, err
		}
		if it.WarehouseID != in.WarehouseID {
			return nil, fmt.Errorf("الصنف «%s» لا يتبع المستودع المحدد", it.Name)
		}
		factor, err := stock.FactorOf(tx, it.ID, l.UnitID)
		if err != nil {
			return nil, err
		}
		actual, err := units.ToBase(l.Qty, factor, true)
		if err != nil {
			return nil, fmt.Errorf("«%s»: %w", it.Name, err)
		}
		diff := actual - it.Balance
		if diff == 0 {
			res.Unchanged++
			continue
		}
		if _, err := stock.Apply(tx, stock.Entry{ItemID: it.ID, Delta: diff, Type: stock.TypeAdjust, Note: note}); err != nil {
			return nil, err
		}
		res.Adjusted++
	}
	if res.Adjusted+res.Unchanged == 0 {
		return nil, errors.New("لم تُدخل أي كمية فعلية")
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return res, nil
}

// ---------- التقارير ----------

type ReportFilter struct {
	WarehouseID  int64  `json:"warehouseId"`  // 0 = الكل
	DepartmentID int64  `json:"departmentId"` // يخص جدول الاستهلاك فقط
	From         string `json:"from"`         // ISO-8601، شامل
	To           string `json:"to"`           // ISO-8601، غير شامل
}

// QtyRow صف تجميعي: الكمية الكلية لصنف (مع القسم في تقرير الاستهلاك).
type QtyRow struct {
	Department    string `json:"department"`
	ItemID        int64  `json:"itemId"`
	ItemName      string `json:"itemName"`
	WarehouseName string `json:"warehouseName"`
	BaseUnit      string `json:"baseUnit"`
	Total         int64  `json:"total"` // بوحدة الأساس
	TotalText     string `json:"totalText"`
}

type TypeCount struct {
	Type  string `json:"type"` // in | out | transfer | waste | adjust
	Count int64  `json:"count"`
}

type ReportDTO struct {
	Consumption []QtyRow    `json:"consumption"` // الصرف لكل قسم وصنف
	Waste       []QtyRow    `json:"waste"`       // التالف لكل صنف
	Counts      []TypeCount `json:"counts"`
}

type ReportService struct{ base }

func NewReportService(m *db.Manager) *ReportService { return &ReportService{base{m}} }

func (s *ReportService) Get(f ReportFilter) (*ReportDTO, error) {
	return buildReport(s.m.DB(), f)
}

// qtyRows يجمّع حركات نوع واحد (out أو waste). byDept يضيف القسم إلى التجميع.
func qtyRows(q stock.Q, typ string, byDept bool, f ReportFilter, from, to string) ([]QtyRow, error) {
	where := "m.type = ?"
	args := []any{typ}
	if f.WarehouseID > 0 {
		where += " AND m.warehouse_id = ?"
		args = append(args, f.WarehouseID)
	}
	if byDept && f.DepartmentID > 0 {
		where += " AND m.department_id = ?"
		args = append(args, f.DepartmentID)
	}
	if from != "" {
		where += " AND m.created_at >= ?"
		args = append(args, from)
	}
	if to != "" {
		where += " AND m.created_at < ?"
		args = append(args, to)
	}
	deptCol, group, order := "''", "i.id", "i.name"
	if byDept {
		deptCol, group, order = "COALESCE(d.name, '')", "m.department_id, i.id", "COALESCE(d.name, ''), i.name"
	}
	rows, err := q.Query(`SELECT `+deptCol+`, i.id, i.name, w.name, i.base_unit, -SUM(m.delta)
		FROM movements m
		JOIN items i ON i.id = m.item_id
		JOIN warehouses w ON w.id = m.warehouse_id
		LEFT JOIN departments d ON d.id = m.department_id
		WHERE `+where+` GROUP BY `+group+` ORDER BY `+order, args...)
	if err != nil {
		return nil, err
	}
	out := []QtyRow{}
	ids := []int64{}
	for rows.Next() {
		var r QtyRow
		if err := rows.Scan(&r.Department, &r.ItemID, &r.ItemName, &r.WarehouseName, &r.BaseUnit, &r.Total); err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, r)
		ids = append(ids, r.ItemID)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()

	um, err := loadUnitMap(q, ids)
	if err != nil {
		return nil, err
	}
	for i := range out {
		out[i].TotalText = units.Format(out[i].Total, um[out[i].ItemID], out[i].BaseUnit)
	}
	return out, nil
}

func buildReport(q stock.Q, f ReportFilter) (*ReportDTO, error) {
	from, err := parseISO(f.From)
	if err != nil {
		return nil, err
	}
	to, err := parseISO(f.To)
	if err != nil {
		return nil, err
	}
	r := &ReportDTO{}
	if r.Consumption, err = qtyRows(q, stock.TypeOut, true, f, from, to); err != nil {
		return nil, err
	}
	// المرتجع من الأقسام يُطرح من صرفها: الاستهلاك الفعلي = صرف − ترجيع
	if r.Consumption, err = netSectionReturns(q, r.Consumption, f, from, to); err != nil {
		return nil, err
	}
	if r.Waste, err = qtyRows(q, stock.TypeWaste, false, f, from, to); err != nil {
		return nil, err
	}

	// عدد الحركات حسب النوع. التحويل يُعدّ مرة واحدة (الطرف الصادر فقط).
	where := "m.type <> 'transfer_in'"
	args := []any{}
	if f.WarehouseID > 0 {
		where += " AND m.warehouse_id = ?"
		args = append(args, f.WarehouseID)
	}
	if from != "" {
		where += " AND m.created_at >= ?"
		args = append(args, from)
	}
	if to != "" {
		where += " AND m.created_at < ?"
		args = append(args, to)
	}
	rows, err := q.Query(`SELECT m.type, count(*) FROM movements m WHERE `+where+` GROUP BY m.type`, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	r.Counts = []TypeCount{}
	for rows.Next() {
		var t TypeCount
		if err := rows.Scan(&t.Type, &t.Count); err != nil {
			return nil, err
		}
		if t.Type == stock.TypeTransferOut {
			t.Type = "transfer"
		}
		r.Counts = append(r.Counts, t)
	}
	return r, rows.Err()
}

// netSectionReturns يطرح الكميات المرجّعة من الأقسام من صرفها، لكل قسم وصنف.
func netSectionReturns(q stock.Q, consumption []QtyRow, f ReportFilter, from, to string) ([]QtyRow, error) {
	where := "m.type = 'in' AND m.department_id IS NOT NULL"
	args := []any{}
	if f.WarehouseID > 0 {
		where += " AND m.warehouse_id = ?"
		args = append(args, f.WarehouseID)
	}
	if f.DepartmentID > 0 {
		where += " AND m.department_id = ?"
		args = append(args, f.DepartmentID)
	}
	if from != "" {
		where += " AND m.created_at >= ?"
		args = append(args, from)
	}
	if to != "" {
		where += " AND m.created_at < ?"
		args = append(args, to)
	}
	rows, err := q.Query(`SELECT COALESCE(d.name, ''), m.item_id, SUM(m.delta)
		FROM movements m LEFT JOIN departments d ON d.id = m.department_id
		WHERE `+where+` GROUP BY m.department_id, m.item_id`, args...)
	if err != nil {
		return nil, err
	}
	returned := map[string]int64{}
	for rows.Next() {
		var dept string
		var item, qty int64
		if err := rows.Scan(&dept, &item, &qty); err != nil {
			rows.Close()
			return nil, err
		}
		returned[fmt.Sprintf("%s|%d", dept, item)] = qty
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()
	out := []QtyRow{}
	for _, r := range consumption {
		r.Total -= returned[fmt.Sprintf("%s|%d", r.Department, r.ItemID)]
		if r.Total > 0 {
			out = append(out, r)
		}
	}
	return out, nil
}
