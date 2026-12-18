package services

import (
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"warehouse-app/internal/db"
	"warehouse-app/internal/stock"
)

// SectionService يدير طريقة كل قسم، والترجيع، والترحيل التلقائي.
type SectionService struct{ m *db.Manager }

func NewSectionService(m *db.Manager) *SectionService { return &SectionService{m: m} }

// SectionRow قسم مع طريقته.
type SectionRow struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
	Mode string `json:"mode"`
}

// ItemFlag صنف مع قابليته للترجيع.
type ItemFlag struct {
	ID         int64  `json:"id"`
	Name       string `json:"name"`
	BaseUnit   string `json:"baseUnit"`
	Returnable bool   `json:"returnable"`
}

// StockLine ما بقي عند القسم من صنف.
type StockLine struct {
	ItemID   int64  `json:"itemId"`
	Name     string `json:"name"`
	BaseUnit string `json:"baseUnit"`
	Qty      int64  `json:"qty"`
}

// SectionsConfig كل إعدادات الأقسام والترحيل.
type SectionsConfig struct {
	PostTime    string       `json:"postTime"`
	Departments []SectionRow `json:"departments"`
	Items       []ItemFlag   `json:"items"`
}

const defaultPostTime = "23:30"

func validMode(m string) bool {
	return m == stock.ModeNone || m == stock.ModeReturn || m == stock.ModeAuto
}

// Config يعيد الأقسام والأصناف وإعدادات الترحيل.
func (s *SectionService) Config() (*SectionsConfig, error) {
	q := s.m.DB()
	out := &SectionsConfig{PostTime: defaultPostTime, Departments: []SectionRow{}, Items: []ItemFlag{}}
	var pt string
	if err := q.QueryRow(`SELECT value FROM settings WHERE key = 'section_post_time'`).Scan(&pt); err == nil && pt != "" {
		out.PostTime = pt
	}
	rows, err := q.Query(`SELECT d.id, d.name, COALESCE(g.mode, 'none')
		FROM departments d LEFT JOIN section_settings g ON g.department_id = d.id
		WHERE d.is_active = 1 ORDER BY d.name`)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var r SectionRow
		if err := rows.Scan(&r.ID, &r.Name, &r.Mode); err != nil {
			rows.Close()
			return nil, err
		}
		out.Departments = append(out.Departments, r)
	}
	rows.Close()
	irows, err := q.Query(`SELECT id, name, base_unit, returnable FROM items WHERE is_active = 1 ORDER BY name`)
	if err != nil {
		return nil, err
	}
	defer irows.Close()
	for irows.Next() {
		var it ItemFlag
		var ret int
		if err := irows.Scan(&it.ID, &it.Name, &it.BaseUnit, &ret); err != nil {
			return nil, err
		}
		it.Returnable = ret == 1
		out.Items = append(out.Items, it)
	}
	return out, irows.Err()
}

// SetMode يحدد طريقة القسم.
func (s *SectionService) SetMode(deptID int64, mode string) error {
	if !validMode(mode) {
		return errors.New("طريقة القسم غير صحيحة")
	}
	if err := stock.RequireActive(s.m.DB(), "departments", deptID, "القسم"); err != nil {
		return err
	}
	_, err := s.m.DB().Exec(`INSERT INTO section_settings(department_id, mode) VALUES(?, ?)
		ON CONFLICT(department_id) DO UPDATE SET mode = excluded.mode`, deptID, mode)
	return err
}

// SetPostTime يحدد وقت الترحيل التلقائي الشامل بصيغة HH:MM.
func (s *SectionService) SetPostTime(hhmm string) error {
	t, err := time.Parse("15:04", strings.TrimSpace(hhmm))
	if err != nil {
		return errors.New("وقت الترحيل يجب أن يكون بالشكل HH:MM")
	}
	_, err = s.m.DB().Exec(`INSERT INTO settings(key, value) VALUES('section_post_time', ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, t.Format("15:04"))
	return err
}

// SetReturnable يحدد هل يُسمح بترجيع الصنف.
func (s *SectionService) SetReturnable(itemID int64, on bool) error {
	v := 0
	if on {
		v = 1
	}
	res, err := s.m.DB().Exec(`UPDATE items SET returnable = ? WHERE id = ?`, v, itemID)
	if err != nil {
		return err
	}
	if n, _ := res.RowsAffected(); n == 0 {
		return errors.New("الصنف غير موجود")
	}
	return nil
}

// Stock يعيد ما بقي عند القسم من كل صنف.
func (s *SectionService) Stock(deptID int64) ([]StockLine, error) {
	rows, err := s.m.DB().Query(`SELECT s.item_id, i.name, i.base_unit, s.qty
		FROM section_stock s JOIN items i ON i.id = s.item_id
		WHERE s.department_id = ? AND s.qty > 0 ORDER BY i.name`, deptID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []StockLine{}
	for rows.Next() {
		var l StockLine
		if err := rows.Scan(&l.ItemID, &l.Name, &l.BaseUnit, &l.Qty); err != nil {
			return nil, err
		}
		out = append(out, l)
	}
	return out, rows.Err()
}

// Return يرجّع كمية من رصيد القسم إلى المخزن. الكمية بالوحدة الأساسية للصنف.
func (s *SectionService) Return(deptID, itemID, qty int64, note string) (int64, error) {
	tx, err := s.m.DB().Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	bal, err := stock.Return(tx, itemID, deptID, qty, note)
	if err != nil {
		return 0, err
	}
	return bal, tx.Commit()
}

// RunAutoPost يرحّل المتبقي عند الأقسام التلقائية حسب وقت الترحيل المحفوظ.
func (s *SectionService) RunAutoPost(now time.Time) (int64, error) {
	cfg, err := s.Config()
	if err != nil {
		return 0, err
	}
	tx, err := s.m.DB().Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	n, err := stock.AutoPost(tx, now, cfg.PostTime)
	if err != nil {
		return 0, fmt.Errorf("تعذّر الترحيل التلقائي: %w", err)
	}
	return n, tx.Commit()
}

// StartAutoPost يفحص كل دقيقة إن حان وقت الترحيل. يعمل في الخلفية طوال عمر البرنامج.
func StartAutoPost(m *db.Manager) {
	svc := NewSectionService(m)
	go func() {
		t := time.NewTicker(time.Minute)
		defer t.Stop()
		for now := range t.C {
			if n, err := svc.RunAutoPost(now); err != nil {
				log.Println("الترحيل التلقائي:", err)
			} else if n > 0 {
				log.Printf("الترحيل التلقائي: %d سطر", n)
			}
		}
	}()
}

// ReturnRow سطر في سجل الترجيع.
type ReturnRow struct {
	ID         int64  `json:"id"`
	At         string `json:"at"`
	Department string `json:"department"`
	ItemName   string `json:"itemName"`
	BaseUnit   string `json:"baseUnit"`
	Qty        int64  `json:"qty"`
	Note       string `json:"note"`
}

// ReturnHistory يعيد آخر عمليات الترجيع من الأقسام إلى المخزن، الأحدث أولاً.
func (s *SectionService) ReturnHistory(limit int64) ([]ReturnRow, error) {
	if limit <= 0 || limit > 500 {
		limit = 100
	}
	rows, err := s.m.DB().Query(`SELECT m.id, m.created_at, COALESCE(d.name, ''), i.name, i.base_unit, m.delta, COALESCE(m.note, '')
		FROM movements m
		JOIN items i ON i.id = m.item_id
		LEFT JOIN departments d ON d.id = m.department_id
		WHERE m.type = 'in' AND m.department_id IS NOT NULL
		ORDER BY m.id DESC LIMIT ?`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []ReturnRow{}
	for rows.Next() {
		var r ReturnRow
		if err := rows.Scan(&r.ID, &r.At, &r.Department, &r.ItemName, &r.BaseUnit, &r.Qty, &r.Note); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// PostPreviewRow سطر في تقرير ما سيُرحَّل نهائياً.
type PostPreviewRow struct {
	Department string `json:"department"`
	ItemName   string `json:"itemName"`
	BaseUnit   string `json:"baseUnit"`
	Qty        int64  `json:"qty"`
}

// PostPreview يعرض ما سيُرحَّل إن ضُغط «ترحيل الكل»، دون أي تعديل.
func (s *SectionService) PostPreview() ([]PostPreviewRow, error) {
	rows, err := s.m.DB().Query(`SELECT d.name, i.name, i.base_unit, s.qty
		FROM section_stock s
		JOIN section_settings g ON g.department_id = s.department_id
		JOIN departments d ON d.id = s.department_id
		JOIN items i ON i.id = s.item_id
		WHERE g.mode IN ('return', 'auto') AND s.qty > 0
		ORDER BY d.name, i.name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []PostPreviewRow{}
	for rows.Next() {
		var r PostPreviewRow
		if err := rows.Scan(&r.Department, &r.ItemName, &r.BaseUnit, &r.Qty); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// PostAllNow يرحّل فوراً كل المتبقي عند الأقسام التي تسمح بالترجيع أو بالترحيل.
func (s *SectionService) PostAllNow() (int64, error) {
	tx, err := s.m.DB().Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	n, err := stock.PostAll(tx, time.Now())
	if err != nil {
		return 0, err
	}
	return n, tx.Commit()
}
