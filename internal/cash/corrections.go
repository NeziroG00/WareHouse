package cash

import (
	"encoding/json"

	"warehouse-app/internal/db"
)

type CashCorrectionService struct{ base }

func NewCashCorrectionService(m *db.Manager) *CashCorrectionService { return &CashCorrectionService{base{m}} }

type CorrectionFilter struct {
	From   string `json:"from"`   // وقت التصحيح نفسه (شاملة)
	To     string `json:"to"`     // غير شاملة
	Entity string `json:"entity"` // "" | expense | closing
	Limit  int    `json:"limit"`
	Offset int    `json:"offset"`
}

type CorrectionPage struct {
	Rows  []CorrectionDTO `json:"rows"`
	Total int             `json:"total"`
}

const exportAll = -1 // LIMIT -1 في SQLite = بلا حد

func listCorrections(q Q, f CorrectionFilter) (*CorrectionPage, error) {
	from, to, err := rangeBounds(f.From, f.To)
	if err != nil {
		return nil, err
	}
	where := `WHERE r.created_at >= ? AND r.created_at < ?`
	args := []any{from, to}
	if f.Entity == "expense" || f.Entity == "closing" {
		where += ` AND r.entity = ?`
		args = append(args, f.Entity)
	}

	page := &CorrectionPage{Rows: []CorrectionDTO{}}
	if err := q.QueryRow(`SELECT COUNT(*) FROM cash_corrections r `+where, args...).Scan(&page.Total); err != nil {
		return nil, err
	}

	limit := f.Limit
	if limit != exportAll {
		if limit <= 0 {
			limit = 50
		}
		if limit > 500 {
			limit = 500
		}
	}
	if f.Offset < 0 {
		f.Offset = 0
	}
	rows, err := q.Query(`SELECT r.id, r.entity, r.entity_id, r.session_id, COALESCE(s.closed_at, s.opened_at), s.label,
		r.before_json, r.after_json, r.reason, r.created_at
		FROM cash_corrections r JOIN cash_sessions s ON s.id = r.session_id `+where+`
		ORDER BY r.id DESC LIMIT ? OFFSET ?`, append(args, limit, f.Offset)...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var c CorrectionDTO
		var bj, aj string
		if err := rows.Scan(&c.ID, &c.Entity, &c.EntityID, &c.SessionID, &c.SessionAt, &c.SessionLabel,
			&bj, &aj, &c.Reason, &c.CreatedAt); err != nil {
			return nil, err
		}
		_ = json.Unmarshal([]byte(bj), &c.Before)
		_ = json.Unmarshal([]byte(aj), &c.After)
		page.Rows = append(page.Rows, c)
	}
	return page, rows.Err()
}

// List يعيد سجل كل التصحيحات (الأحدث أولاً) مع الترقيم.
func (s *CashCorrectionService) List(f CorrectionFilter) (*CorrectionPage, error) {
	return listCorrections(s.m.DB(), f)
}
