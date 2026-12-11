package services

import (
	"database/sql"
	"errors"

	"warehouse-app/internal/db"
	"warehouse-app/internal/stock"
	"warehouse-app/internal/units"
)

type ItemDTO struct {
	ID            int64        `json:"id"`
	WarehouseID   int64        `json:"warehouseId"`
	WarehouseName string       `json:"warehouseName"`
	Name          string       `json:"name"`
	BaseUnit      string       `json:"baseUnit"`
	Balance       int64        `json:"balance"`
	BalanceText   string       `json:"balanceText"`
	MinQty        int64        `json:"minQty"`
	MinText       string       `json:"minText"`
	MinInput      string       `json:"minInput"`     // قيمة الحد الأدنى لحقل التعديل
	MinInputUnit  string       `json:"minInputUnit"` // وحدتها
	WarnPercent   int64        `json:"warnPercent"`
	Alert         string       `json:"alert"` // ok | near | low
	IsActive      bool         `json:"isActive"`
	HasMovements  bool         `json:"hasMovements"`
	Units         []units.Unit `json:"units"`
}

type ItemFilter struct {
	WarehouseID     int64  `json:"warehouseId"` // 0 = كل المستودعات
	Search          string `json:"search"`
	IncludeInactive bool   `json:"includeInactive"`
}

type UnitInput struct {
	Name   string `json:"name"`
	Factor int64  `json:"factor"`
}

type ItemInput struct {
	ID          int64       `json:"id"` // 0 = صنف جديد
	Name        string      `json:"name"`
	WarehouseID int64       `json:"warehouseId"`
	BaseUnit    string      `json:"baseUnit"`
	Units       []UnitInput `json:"units"` // الوحدات الإضافية فقط (غير الأساس)
	MinQty      string      `json:"minQty"`
	MinUnit     string      `json:"minUnit"` // اسم الوحدة؛ فارغ = الأساس
	WarnPercent int64       `json:"warnPercent"`
}

type ItemService struct{ base }

func NewItemService(m *db.Manager) *ItemService { return &ItemService{base{m}} }

// queryItems يقرأ الأصناف مع وحداتها. لا يُستدعى داخل استعلام آخر مفتوح.
func queryItems(q stock.Q, where string, args ...any) ([]ItemDTO, error) {
	rows, err := q.Query(`SELECT i.id, i.warehouse_id, w.name, i.name, i.base_unit, i.balance, i.min_qty,
			i.warn_percent, i.is_active, EXISTS(SELECT 1 FROM movements m WHERE m.item_id = i.id)
		FROM items i JOIN warehouses w ON w.id = i.warehouse_id
		WHERE `+where+` ORDER BY w.name, i.name`, args...)
	if err != nil {
		return nil, err
	}
	out := []ItemDTO{}
	ids := []int64{}
	for rows.Next() {
		var d ItemDTO
		if err := rows.Scan(&d.ID, &d.WarehouseID, &d.WarehouseName, &d.Name, &d.BaseUnit, &d.Balance, &d.MinQty,
			&d.WarnPercent, &d.IsActive, &d.HasMovements); err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, d)
		ids = append(ids, d.ID)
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
		d := &out[i]
		d.Units = um[d.ID]
		if d.Units == nil {
			d.Units = []units.Unit{}
		}
		d.BalanceText = units.Format(d.Balance, d.Units, d.BaseUnit)
		d.MinText = units.Format(d.MinQty, d.Units, d.BaseUnit)
		d.MinInput, d.MinInputUnit = units.BestExact(d.MinQty, d.Units, d.BaseUnit)
		d.Alert = stock.AlertLevel(d.Balance, d.MinQty, d.WarnPercent)
	}
	return out, nil
}

func (s *ItemService) List(f ItemFilter) ([]ItemDTO, error) {
	where := "1=1"
	args := []any{}
	if f.WarehouseID > 0 {
		where += " AND i.warehouse_id = ?"
		args = append(args, f.WarehouseID)
	}
	if !f.IncludeInactive {
		where += " AND i.is_active = 1"
	}
	if f.Search != "" {
		where += ` AND i.name LIKE ? ESCAPE '\'`
		args = append(args, likeEscape(f.Search))
	}
	return queryItems(s.m.DB(), where, args...)
}

func (s *ItemService) Get(id int64) (*ItemDTO, error) {
	items, err := queryItems(s.m.DB(), "i.id = ?", id)
	if err != nil {
		return nil, err
	}
	if len(items) == 0 {
		return nil, errors.New("الصنف غير موجود")
	}
	return &items[0], nil
}

// prepare يتحقق من المدخلات ويعيد (الاسم، قائمة الوحدات الكاملة، الحد الأدنى بوحدة الأساس).
func prepare(in ItemInput) (string, []units.Unit, int64, error) {
	name, err := cleanName(in.Name, "اسم الصنف")
	if err != nil {
		return "", nil, 0, err
	}
	extra := make([]units.Unit, len(in.Units))
	for i, u := range in.Units {
		extra[i] = units.Unit{Name: u.Name, Factor: u.Factor}
	}
	all, err := units.Validate(in.BaseUnit, extra)
	if err != nil {
		return "", nil, 0, err
	}
	var minBase int64
	if in.MinQty != "" {
		factor := int64(1)
		if in.MinUnit != "" {
			found := false
			for _, u := range all {
				if u.Name == in.MinUnit {
					factor, found = u.Factor, true
					break
				}
			}
			if !found {
				return "", nil, 0, errors.New("وحدة الحد الأدنى غير معرّفة للصنف")
			}
		}
		minBase, err = units.ToBase(in.MinQty, factor, true)
		if err != nil {
			return "", nil, 0, errors.New("الحد الأدنى: " + err.Error())
		}
	}
	if in.WarnPercent < 0 || in.WarnPercent > 1000 {
		return "", nil, 0, errors.New("نسبة التحذير يجب أن تكون بين 0 و 1000")
	}
	return name, all, minBase, nil
}

func replaceUnits(tx *sql.Tx, itemID int64, all []units.Unit) error {
	if _, err := tx.Exec(`DELETE FROM item_units WHERE item_id = ?`, itemID); err != nil {
		return err
	}
	for _, u := range all {
		if _, err := tx.Exec(`INSERT INTO item_units (item_id, name, factor) VALUES (?, ?, ?)`, itemID, u.Name, u.Factor); err != nil {
			return err
		}
	}
	return nil
}

func (s *ItemService) Create(in ItemInput) (*ItemDTO, error) {
	name, all, minBase, err := prepare(in)
	if err != nil {
		return nil, err
	}
	tx, err := s.m.DB().Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	if err := stock.RequireActive(tx, "warehouses", in.WarehouseID, "المستودع"); err != nil {
		return nil, err
	}
	res, err := tx.Exec(`INSERT INTO items (warehouse_id, name, base_unit, min_qty, warn_percent) VALUES (?, ?, ?, ?, ?)`,
		in.WarehouseID, name, all[0].Name, minBase, in.WarnPercent)
	if err != nil {
		return nil, friendly(err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return nil, err
	}
	if err := replaceUnits(tx, id, all); err != nil {
		return nil, friendly(err)
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return s.Get(id)
}

func (s *ItemService) Update(in ItemInput) (*ItemDTO, error) {
	name, all, minBase, err := prepare(in)
	if err != nil {
		return nil, err
	}
	tx, err := s.m.DB().Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	cur, err := stock.GetItem(tx, in.ID)
	if err != nil {
		return nil, err
	}
	var moves int
	if err := tx.QueryRow(`SELECT count(*) FROM movements WHERE item_id = ?`, in.ID).Scan(&moves); err != nil {
		return nil, err
	}
	if moves > 0 {
		if cur.WarehouseID != in.WarehouseID {
			return nil, errors.New("لا يمكن نقل الصنف إلى مستودع آخر بعد تسجيل حركات عليه؛ استخدم «تحويل»")
		}
		if cur.BaseUnit != all[0].Name {
			return nil, errors.New("لا يمكن تغيير وحدة الأساس بعد تسجيل حركات على الصنف")
		}
	} else if cur.WarehouseID != in.WarehouseID {
		if err := stock.RequireActive(tx, "warehouses", in.WarehouseID, "المستودع"); err != nil {
			return nil, err
		}
	}
	if _, err := tx.Exec(`UPDATE items SET warehouse_id = ?, name = ?, base_unit = ?, min_qty = ?, warn_percent = ? WHERE id = ?`,
		in.WarehouseID, name, all[0].Name, minBase, in.WarnPercent, in.ID); err != nil {
		return nil, friendly(err)
	}
	if err := replaceUnits(tx, in.ID, all); err != nil {
		return nil, friendly(err)
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return s.Get(in.ID)
}

func (s *ItemService) SetActive(id int64, active bool) error {
	d := s.m.DB()
	if !active {
		it, err := stock.GetItem(d, id)
		if err != nil {
			return err
		}
		if it.Balance > 0 {
			return errors.New("لا يمكن تعطيل صنف رصيده أكبر من صفر؛ اصرفه أو سوِّ رصيده أولاً")
		}
	}
	_, err := d.Exec(`UPDATE items SET is_active = ? WHERE id = ?`, active, id)
	return err
}

// ---------- المستودعات والأقسام ----------

// Named يمثل مستودعاً أو قسماً.
type Named struct {
	ID        int64  `json:"id"`
	Name      string `json:"name"`
	Notes     string `json:"notes"`
	IsActive  bool   `json:"isActive"`
	ItemCount int64  `json:"itemCount"` // للمستودعات فقط: عدد الأصناف النشطة
}

type NamedInput struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Notes string `json:"notes"`
}

func listNamed(q stock.Q, table string, includeInactive bool) ([]Named, error) {
	var query string
	if table == "warehouses" {
		query = `SELECT w.id, w.name, w.notes, w.is_active,
			(SELECT count(*) FROM items i WHERE i.warehouse_id = w.id AND i.is_active = 1) FROM warehouses w`
		if !includeInactive {
			query += ` WHERE w.is_active = 1`
		}
		query += ` ORDER BY w.name`
	} else {
		query = `SELECT id, name, notes, is_active, 0 FROM departments`
		if !includeInactive {
			query += ` WHERE is_active = 1`
		}
		query += ` ORDER BY name`
	}
	rows, err := q.Query(query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []Named{}
	for rows.Next() {
		var n Named
		if err := rows.Scan(&n.ID, &n.Name, &n.Notes, &n.IsActive, &n.ItemCount); err != nil {
			return nil, err
		}
		out = append(out, n)
	}
	return out, rows.Err()
}

func saveNamed(q stock.Q, table string, in NamedInput) error {
	name, err := cleanName(in.Name, "الاسم")
	if err != nil {
		return err
	}
	if in.ID == 0 {
		_, err = q.Exec(`INSERT INTO `+table+` (name, notes) VALUES (?, ?)`, name, in.Notes)
	} else {
		_, err = q.Exec(`UPDATE `+table+` SET name = ?, notes = ? WHERE id = ?`, name, in.Notes, in.ID)
	}
	return friendly(err)
}

type WarehouseService struct{ base }

func NewWarehouseService(m *db.Manager) *WarehouseService { return &WarehouseService{base{m}} }

func (s *WarehouseService) List(includeInactive bool) ([]Named, error) {
	return listNamed(s.m.DB(), "warehouses", includeInactive)
}

func (s *WarehouseService) Save(in NamedInput) error {
	return saveNamed(s.m.DB(), "warehouses", in)
}

func (s *WarehouseService) SetActive(id int64, active bool) error {
	d := s.m.DB()
	if !active {
		var n int
		if err := d.QueryRow(`SELECT count(*) FROM items WHERE warehouse_id = ? AND is_active = 1`, id).Scan(&n); err != nil {
			return err
		}
		if n > 0 {
			return errors.New("لا يمكن تعطيل مستودع فيه أصناف نشطة؛ انقلها أو عطّلها أولاً")
		}
	}
	_, err := d.Exec(`UPDATE warehouses SET is_active = ? WHERE id = ?`, active, id)
	return err
}

type DepartmentService struct{ base }

func NewDepartmentService(m *db.Manager) *DepartmentService { return &DepartmentService{base{m}} }

func (s *DepartmentService) List(includeInactive bool) ([]Named, error) {
	return listNamed(s.m.DB(), "departments", includeInactive)
}

func (s *DepartmentService) Save(in NamedInput) error {
	return saveNamed(s.m.DB(), "departments", in)
}

func (s *DepartmentService) SetActive(id int64, active bool) error {
	_, err := s.m.DB().Exec(`UPDATE departments SET is_active = ? WHERE id = ?`, active, id)
	return err
}
