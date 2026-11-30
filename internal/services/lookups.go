package services

import (
	"errors"

	"warehouse-app/internal/db"
	"warehouse-app/internal/stock"
)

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

// ---------- المستودعات ----------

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

// ---------- الأقسام ----------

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
