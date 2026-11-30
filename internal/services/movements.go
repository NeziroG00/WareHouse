package services

import (
	"errors"
	"strings"

	"warehouse-app/internal/db"
	"warehouse-app/internal/stock"
	"warehouse-app/internal/units"
)

type MoveInput struct {
	ItemID        int64  `json:"itemId"`
	Qty           string `json:"qty"` // نص عشري مثل "1.5"
	UnitID        int64  `json:"unitId"`
	DepartmentID  int64  `json:"departmentId"`  // للصرف فقط
	ToWarehouseID int64  `json:"toWarehouseId"` // للتحويل فقط
	Note          string `json:"note"`
}

type MoveResult struct {
	ItemName    string `json:"itemName"`
	BalanceText string `json:"balanceText"` // رصيد الصنف (المصدر في التحويل) بعد الحركة
}

type MovementFilter struct {
	WarehouseID  int64  `json:"warehouseId"`
	DepartmentID int64  `json:"departmentId"`
	ItemID       int64  `json:"itemId"`
	Type         string `json:"type"` // in | out | transfer | waste | adjust | فارغ = الكل
	From         string `json:"from"` // ISO-8601، شامل
	To           string `json:"to"`   // ISO-8601، غير شامل
	Search       string `json:"search"`
	Limit        int    `json:"limit"`
	Offset       int    `json:"offset"`
}

type MovementDTO struct {
	ID                   int64  `json:"id"`
	ItemID               int64  `json:"itemId"`
	ItemName             string `json:"itemName"`
	WarehouseID          int64  `json:"warehouseId"`
	WarehouseName        string `json:"warehouseName"`
	Type                 string `json:"type"`
	Delta                int64  `json:"delta"`
	DeltaText            string `json:"deltaText"`
	BalanceAfterText     string `json:"balanceAfterText"`
	Department           string `json:"department"`
	CounterpartWarehouse string `json:"counterpartWarehouse"` // للتحويل: المستودع المقابل
	Note                 string `json:"note"`
	CreatedAt            string `json:"createdAt"`
	BaseUnit             string `json:"baseUnit"`
}

// ExportAll قيمة خاصة لـ MovementFilter.Limit تعني: بلا حد (للتصدير فقط).
const ExportAll = -1

type MovementPage struct {
	Rows  []MovementDTO `json:"rows"`
	Total int64         `json:"total"`
}

type MovementService struct{ base }

func NewMovementService(m *db.Manager) *MovementService { return &MovementService{base{m}} }

func (s *MovementService) Receive(in MoveInput) (*MoveResult, error) { return s.run(stock.TypeIn, in) }
func (s *MovementService) Issue(in MoveInput) (*MoveResult, error)   { return s.run(stock.TypeOut, in) }
func (s *MovementService) Waste(in MoveInput) (*MoveResult, error)   { return s.run(stock.TypeWaste, in) }
func (s *MovementService) Transfer(in MoveInput) (*MoveResult, error) {
	return s.run(stock.TypeTransferOut, in)
}

func (s *MovementService) run(typ string, in MoveInput) (*MoveResult, error) {
	tx, err := s.m.DB().Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	factor, err := stock.FactorOf(tx, in.ItemID, in.UnitID)
	if err != nil {
		return nil, err
	}
	qty, err := units.ToBase(in.Qty, factor, false)
	if err != nil {
		return nil, err
	}
	note := strings.TrimSpace(in.Note)

	var bal int64
	switch typ {
	case stock.TypeIn:
		bal, err = stock.Apply(tx, stock.Entry{ItemID: in.ItemID, Delta: qty, Type: typ, Note: note})
	case stock.TypeOut:
		if in.DepartmentID == 0 {
			return nil, errors.New("اختر القسم الذي صُرفت له البضاعة")
		}
		if err = stock.RequireActive(tx, "departments", in.DepartmentID, "القسم"); err != nil {
			return nil, err
		}
		bal, err = stock.Apply(tx, stock.Entry{ItemID: in.ItemID, Delta: -qty, Type: typ, DepartmentID: in.DepartmentID, Note: note})
	case stock.TypeWaste:
		bal, err = stock.Apply(tx, stock.Entry{ItemID: in.ItemID, Delta: -qty, Type: typ, Note: note})
	case stock.TypeTransferOut:
		if in.ToWarehouseID == 0 {
			return nil, errors.New("اختر المستودع الهدف")
		}
		bal, err = stock.Transfer(tx, in.ItemID, in.ToWarehouseID, qty, note)
	default:
		return nil, errors.New("نوع حركة غير معروف")
	}
	if err != nil {
		return nil, err
	}

	it, err := stock.GetItem(tx, in.ItemID)
	if err != nil {
		return nil, err
	}
	us, err := stock.LoadUnits(tx, in.ItemID)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return &MoveResult{ItemName: it.Name, BalanceText: units.Format(bal, us, it.BaseUnit)}, nil
}

func (s *MovementService) List(f MovementFilter) (*MovementPage, error) {
	return listMovements(s.m.DB(), f)
}

func listMovements(q stock.Q, f MovementFilter) (*MovementPage, error) {
	from, err := parseISO(f.From)
	if err != nil {
		return nil, err
	}
	to, err := parseISO(f.To)
	if err != nil {
		return nil, err
	}
	where := "1=1"
	args := []any{}
	if f.WarehouseID > 0 {
		where += " AND m.warehouse_id = ?"
		args = append(args, f.WarehouseID)
	}
	if f.DepartmentID > 0 {
		where += " AND m.department_id = ?"
		args = append(args, f.DepartmentID)
	}
	if f.ItemID > 0 {
		where += " AND m.item_id = ?"
		args = append(args, f.ItemID)
	}
	switch f.Type {
	case "":
	case "transfer":
		where += " AND m.type IN ('transfer_out','transfer_in')"
	case stock.TypeIn, stock.TypeOut, stock.TypeWaste, stock.TypeAdjust:
		where += " AND m.type = ?"
		args = append(args, f.Type)
	default:
		return nil, errors.New("نوع حركة غير معروف")
	}
	if from != "" {
		where += " AND m.created_at >= ?"
		args = append(args, from)
	}
	if to != "" {
		where += " AND m.created_at < ?"
		args = append(args, to)
	}
	if f.Search != "" {
		where += ` AND i.name LIKE ? ESCAPE '\'`
		args = append(args, likeEscape(f.Search))
	}

	page := &MovementPage{Rows: []MovementDTO{}}
	if err := q.QueryRow(`SELECT count(*) FROM movements m JOIN items i ON i.id = m.item_id WHERE `+where, args...).
		Scan(&page.Total); err != nil {
		return nil, err
	}

	limit := f.Limit
	if limit != ExportAll && (limit <= 0 || limit > 500) {
		limit = 50
	}
	offset := f.Offset
	if offset < 0 || limit == ExportAll {
		offset = 0
	}
	rows, err := q.Query(`SELECT m.id, m.item_id, i.name, i.base_unit, m.warehouse_id, w.name, m.type, m.delta,
			m.balance_after, COALESCE(d.name, ''), m.note, m.created_at,
			COALESCE((SELECT w2.name FROM movements m2 JOIN warehouses w2 ON w2.id = m2.warehouse_id
				WHERE m2.transfer_id = m.transfer_id AND m2.id <> m.id LIMIT 1), '')
		FROM movements m
		JOIN items i ON i.id = m.item_id
		JOIN warehouses w ON w.id = m.warehouse_id
		LEFT JOIN departments d ON d.id = m.department_id
		WHERE `+where+` ORDER BY m.id DESC LIMIT ? OFFSET ?`, append(args, limit, offset)...)
	if err != nil {
		return nil, err
	}
	bases := map[int64]string{}
	balances := []int64{}
	ids := []int64{}
	seen := map[int64]bool{}
	for rows.Next() {
		var d MovementDTO
		var base string
		var balAfter int64
		if err := rows.Scan(&d.ID, &d.ItemID, &d.ItemName, &base, &d.WarehouseID, &d.WarehouseName, &d.Type, &d.Delta,
			&balAfter, &d.Department, &d.Note, &d.CreatedAt, &d.CounterpartWarehouse); err != nil {
			rows.Close()
			return nil, err
		}
		d.BaseUnit = base
		page.Rows = append(page.Rows, d)
		balances = append(balances, balAfter)
		bases[d.ItemID] = base
		if !seen[d.ItemID] {
			seen[d.ItemID] = true
			ids = append(ids, d.ItemID)
		}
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
	for i := range page.Rows {
		d := &page.Rows[i]
		abs := d.Delta
		if abs < 0 {
			abs = -abs
		}
		d.DeltaText = units.Format(abs, um[d.ItemID], bases[d.ItemID])
		d.BalanceAfterText = units.Format(balances[i], um[d.ItemID], bases[d.ItemID])
	}
	return page, nil
}
