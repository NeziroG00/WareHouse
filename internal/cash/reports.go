package cash

import (
	"sort"

	"warehouse-app/internal/db"
)

type CashReportService struct{ base }

func NewCashReportService(m *db.Manager) *CashReportService { return &CashReportService{base{m}} }

type ReportFilter struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type PurposeRow struct {
	Purpose    string `json:"purpose"`
	Count      int    `json:"count"`
	TotalMinor int64  `json:"totalMinor"`
}

type DiffRow struct {
	SessionID int64  `json:"sessionId"`
	At        string `json:"at"`
	Label     string `json:"label"`
	DiffMinor int64  `json:"diffMinor"`
	Status    string `json:"status"` // shortage | surplus
	Reason    string `json:"reason"`
	Note      string `json:"note"`
}

type ReportTotals struct {
	Sessions      int   `json:"sessions"`
	ExpensesMinor int64 `json:"expensesMinor"`
	ShortageMinor int64 `json:"shortageMinor"`
	SurplusMinor  int64 `json:"surplusMinor"`
	Corrections   int   `json:"corrections"`
}

type ReportDTO struct {
	Totals   ReportTotals `json:"totals"`
	Days     []DaySummary `json:"days"`
	Purposes []PurposeRow `json:"purposes"`
	Diffs    []DiffRow    `json:"diffs"`
}

func buildReport(q Q, from, to string) (*ReportDTO, error) {
	aggs, err := loadAggs(q, from, to)
	if err != nil {
		return nil, err
	}
	rep := &ReportDTO{Days: summarizeDays(aggs), Purposes: []PurposeRow{}, Diffs: []DiffRow{}}
	for _, a := range aggs {
		rep.Totals.Sessions++
		rep.Totals.ExpensesMinor += a.expTotal
		rep.Totals.Corrections += a.corrCount
		if !a.hasClosing || a.diff == 0 {
			continue
		}
		st := "surplus"
		if a.diff < 0 {
			st = "shortage"
			rep.Totals.ShortageMinor += -a.diff
		} else {
			rep.Totals.SurplusMinor += a.diff
		}
		rep.Diffs = append(rep.Diffs, DiffRow{
			SessionID: a.id, At: a.at, Label: a.label, DiffMinor: a.diff, Status: st, Reason: a.reason, Note: a.note,
		})
	}

	rows, err := q.Query(`SELECT e.purpose, COUNT(*), SUM(e.amount_minor)
		FROM cash_expenses e JOIN cash_sessions s ON s.id = e.session_id
		WHERE COALESCE(s.closed_at, s.opened_at) >= ? AND COALESCE(s.closed_at, s.opened_at) < ? AND e.amount_minor > 0
		GROUP BY e.purpose`, from, to)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var p PurposeRow
		if err := rows.Scan(&p.Purpose, &p.Count, &p.TotalMinor); err != nil {
			return nil, err
		}
		rep.Purposes = append(rep.Purposes, p)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	sort.Slice(rep.Purposes, func(i, j int) bool { return rep.Purposes[i].TotalMinor > rep.Purposes[j].TotalMinor })
	return rep, nil
}

// Get يبني تقرير فترة: ملخص الأيام، والمصروفات حسب الغرض، وفروقات الإغلاق.
func (s *CashReportService) Get(f ReportFilter) (*ReportDTO, error) {
	from, to, err := rangeBounds(f.From, f.To)
	if err != nil {
		return nil, err
	}
	return buildReport(s.m.DB(), from, to)
}
