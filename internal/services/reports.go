package services

import (
	"warehouse-app/internal/db"
	"warehouse-app/internal/stock"
	"warehouse-app/internal/units"
)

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
