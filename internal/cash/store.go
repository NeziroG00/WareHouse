package cash

import (
	"encoding/json"
	"errors"
	"sort"

	"warehouse-app/internal/cash/calc"
)

// يحمّل جلسات بالشروط المعطاة مع مصروفاتها وإغلاقها وتصحيحاتها.
// ملاحظة: كل استعلام يُقرأ بالكامل ويُغلق قبل التالي (اتصال واحد بالقاعدة).
func loadSessions(q Q, where string, order string, args ...any) ([]SessionDTO, error) {
	rows, err := q.Query(`SELECT id, label, status, opened_at, COALESCE(closed_at, '') FROM cash_sessions `+where+` ORDER BY `+order, args...)
	if err != nil {
		return nil, err
	}
	out := []SessionDTO{}
	for rows.Next() {
		s := SessionDTO{Expenses: []ExpenseDTO{}, Payouts: []PayoutDTO{}}
		if err := rows.Scan(&s.ID, &s.Label, &s.Status, &s.OpenedAt, &s.ClosedAt); err != nil {
			rows.Close()
			return nil, err
		}
		out = append(out, s)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()
	if len(out) == 0 {
		return out, nil
	}

	idx := make(map[int64]int, len(out))
	ids := make([]any, len(out))
	for i, s := range out {
		idx[s.ID] = i
		ids[i] = s.ID
	}
	in := placeholders(len(ids))

	// المصروفات
	rows, err = q.Query(`SELECT id, session_id, amount_minor, purpose, note, customer_name, customer_phone, remaining_minor, created_at FROM cash_expenses
		WHERE session_id IN (`+in+`) ORDER BY created_at, id`, ids...)
	if err != nil {
		return nil, err
	}
	expIdx := map[int64][2]int{} // id → [فهرس الجلسة، فهرس المصروف]
	for rows.Next() {
		e := ExpenseDTO{History: []CorrectionDTO{}}
		if err := rows.Scan(&e.ID, &e.SessionID, &e.AmountMinor, &e.Purpose, &e.Note,
			&e.CustomerName, &e.CustomerPhone, &e.RemainingMinor, &e.CreatedAt); err != nil {
			rows.Close()
			return nil, err
		}
		e.OriginalAmountMinor = e.AmountMinor
		si := idx[e.SessionID]
		out[si].Expenses = append(out[si].Expenses, e)
		expIdx[e.ID] = [2]int{si, len(out[si].Expenses) - 1}
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()

	// الإغلاقات
	rows, err = q.Query(`SELECT id, session_id, paper_minor, counted_minor, sheet_includes_expenses, diff_minor,
		shortage_reason, note, created_at FROM cash_closings WHERE session_id IN (`+in+`)`, ids...)
	if err != nil {
		return nil, err
	}
	closIdx := map[int64]int{} // id → فهرس الجلسة
	for rows.Next() {
		c := &ClosingDTO{History: []CorrectionDTO{}}
		var inc int
		if err := rows.Scan(&c.ID, &c.SessionID, &c.PaperMinor, &c.CountedMinor, &inc, &c.RecordedDiffMinor,
			&c.ShortageReason, &c.Note, &c.CreatedAt); err != nil {
			rows.Close()
			return nil, err
		}
		c.SheetIncludesExpenses = inc == 1
		si := idx[c.SessionID]
		out[si].Closing = c
		closIdx[c.ID] = si
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()

	// التصحيحات
	rows, err = q.Query(`SELECT id, entity, entity_id, session_id, before_json, after_json, reason, created_at
		FROM cash_corrections WHERE session_id IN (`+in+`) ORDER BY id`, ids...)
	if err != nil {
		return nil, err
	}
	for rows.Next() {
		var c CorrectionDTO
		var bj, aj string
		if err := rows.Scan(&c.ID, &c.Entity, &c.EntityID, &c.SessionID, &bj, &aj, &c.Reason, &c.CreatedAt); err != nil {
			rows.Close()
			return nil, err
		}
		_ = json.Unmarshal([]byte(bj), &c.Before)
		_ = json.Unmarshal([]byte(aj), &c.After)
		switch c.Entity {
		case "expense":
			if p, ok := expIdx[c.EntityID]; ok {
				e := &out[p[0]].Expenses[p[1]]
				e.History = append(e.History, c)
			}
		case "closing":
			if si, ok := closIdx[c.EntityID]; ok && out[si].Closing != nil {
				out[si].Closing.History = append(out[si].Closing.History, c)
			}
		}
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()

	// حركات الزبائن داخل كل جلسة: تسليم باقي، واستلام تسديد، وزيادة باقي أو دَين، وتصحيحاتها
	rows, err = q.Query(`SELECT e.id, e.session_id, e.balance_id, b.customer_name, b.customer_phone, b.direction,
		e.kind, e.delta_minor, e.drawer_effect_minor, e.reason, e.created_at, COALESCE(e.corrects_entry_id, 0), e.remaining_after_minor
		FROM cash_customer_balance_entries e JOIN cash_customer_balances b ON b.id = e.balance_id
		WHERE e.session_id IN (`+in+`) ORDER BY e.created_at, e.id`, ids...)
	if err != nil {
		return nil, err
	}
	payIdx := map[int64][2]int{} // معرّف الحركة → [فهرس الجلسة، فهرس الحركة]
	for rows.Next() {
		var p PayoutDTO
		if err := rows.Scan(&p.EntryID, &p.SessionID, &p.BalanceID, &p.CustomerName, &p.CustomerPhone, &p.Direction,
			&p.Kind, &p.DeltaMinor, &p.DrawerEffectMinor, &p.Reason, &p.CreatedAt, &p.CorrectsEntryID, &p.RemainingAfterMinor); err != nil {
			rows.Close()
			return nil, err
		}
		p.PaidMinor = p.DeltaMinor
		if p.PaidMinor < 0 {
			p.PaidMinor = -p.PaidMinor
		}
		si := idx[p.SessionID]
		out[si].Payouts = append(out[si].Payouts, p)
		payIdx[p.EntryID] = [2]int{si, len(out[si].Payouts) - 1}
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()

	// المشتقات
	for i := range out {
		s := &out[i]
		for _, p := range s.Payouts {
			if p.CorrectsEntryID > 0 {
				if loc, ok := payIdx[p.CorrectsEntryID]; ok {
					t := &out[loc[0]].Payouts[loc[1]]
					t.Corrected = true
					t.CorrectionReason = p.Reason
				}
			}
		}
		// إجمالي الدرج يُحسب بالإشارة: التسليم خروج، واستلام التسديد دخول.
		// الدَين الجديد داخل الجلسة له أثر على الدرج لكنه ليس تسليماً، فيُفصل في خانته.
		kindOf := map[int64]string{}
		for _, p := range s.Payouts {
			kindOf[p.EntryID] = p.Kind
		}
		for _, p := range s.Payouts {
			kind := p.Kind
			if p.Kind == "correction" {
				if k, ok := kindOf[p.CorrectsEntryID]; ok {
					kind = k
				}
			}
			if kind == "increase" {
				s.DebtsMinor += -p.DrawerEffectMinor
			} else {
				s.PayoutsMinor += -p.DrawerEffectMinor
			}
		}
		// الباقي المستحق الناشئ في هذه الجلسة يرفع المتوقع حتى يُسلَّم (لكل حساب: زيادة − مخصوم، بحد أدنى صفر)
		owedInc, owedOut := map[int64]int64{}, map[int64]int64{}
		for _, p := range s.Payouts {
			if p.Direction != "owed_to_customer" {
				continue
			}
			kind := p.Kind
			if p.Kind == "correction" {
				if k, ok := kindOf[p.CorrectsEntryID]; ok {
					kind = k
				}
			}
			if kind == "increase" {
				owedInc[p.BalanceID] += p.DeltaMinor
			} else if kind == "decrease" && p.DrawerEffectMinor == 0 {
				owedOut[p.BalanceID] += -p.DeltaMinor
			}
		}
		for id, inc := range owedInc {
			if inc > owedOut[id] {
				s.DebtsMinor -= inc - owedOut[id]
			}
		}
		for j := range s.Expenses {
			e := &s.Expenses[j]
			if len(e.History) > 0 {
				e.Corrected = true
				e.OriginalAmountMinor = e.History[0].Before.AmountMinor
				e.Voided = e.AmountMinor == 0
			}
			s.ExpensesMinor += e.AmountMinor
			if e.AmountMinor > 0 {
				s.ExpenseCount++
			}
		}
		if c := s.Closing; c != nil {
			c.Corrected = len(c.History) > 0
			r := calc.Compute(c.PaperMinor, s.ExpensesMinor, s.PayoutsMinor, s.DebtsMinor, c.CountedMinor, c.SheetIncludesExpenses)
			c.ExpensesMinor = r.ExpensesMinor
			c.PayoutsMinor = r.PayoutsMinor
			c.DebtsMinor = r.DebtsMinor
			c.ExpectedMinor = r.ExpectedMinor
			c.DiffMinor = r.DiffMinor
			c.Status = string(r.Status)
			c.Stale = r.DiffMinor != c.RecordedDiffMinor
		}
	}
	return out, nil
}

func loadOneSession(q Q, id int64) (*SessionDTO, error) {
	list, err := loadSessions(q, `WHERE id = ?`, `id`, id)
	if err != nil {
		return nil, err
	}
	if len(list) == 0 {
		return nil, errors.New("الجلسة غير موجودة")
	}
	return &list[0], nil
}

func loadOpenSession(q Q) (*SessionDTO, error) {
	list, err := loadSessions(q, `WHERE status = 'open'`, `id DESC`)
	if err != nil {
		return nil, err
	}
	if len(list) == 0 {
		return nil, nil
	}
	return &list[0], nil
}

// openSessionID يعيد رقم الجلسة المفتوحة، وينشئ واحدة إن لم توجد.
func openSessionID(q Q) (int64, error) {
	var id int64
	err := q.QueryRow(`SELECT id FROM cash_sessions WHERE status = 'open'`).Scan(&id)
	if err == nil {
		return id, nil
	}
	res, err := q.Exec(`INSERT INTO cash_sessions(status, opened_at) VALUES ('open', ?)`, nowISO())
	if err != nil {
		return 0, err
	}
	return res.LastInsertId()
}

func sessionExpensesTotal(q Q, sessionID int64) (int64, error) {
	var total int64
	err := q.QueryRow(`SELECT COALESCE(SUM(amount_minor), 0) FROM cash_expenses WHERE session_id = ?`, sessionID).Scan(&total)
	return total, err
}

// entryKindSQL يعطي نوع الحركة الأصلية: تصحيح الحركة يأخذ نوع الحركة التي يصححها.
func entryKindSQL(alias string) string {
	return "COALESCE((SELECT o.kind FROM cash_customer_balance_entries o WHERE o.id = " + alias + ".corrects_entry_id), " + alias + ".kind)"
}

// sessionPayoutsTotal مجموع تسديدات الباقي النقدية في الجلسة (بدون الدَين الداخلي).
func sessionPayoutsTotal(q Q, sessionID int64) (int64, error) {
	var total int64
	err := q.QueryRow(`SELECT COALESCE(-SUM(e.drawer_effect_minor), 0) FROM cash_customer_balance_entries e
		WHERE e.session_id = ? AND `+entryKindSQL("e")+` <> 'increase'`, sessionID).Scan(&total)
	return total, err
}

// sessionDebtsTotal مجموع الدَين الجديد المسجَّل داخل الجلسة، بإشارة الخصم من المتوقع.
// owedOpenSQL الباقي المستحق للزبائن الناشئ في الجلسة ولم يُسلَّم بعد: لكل حساب
// (الزيادة داخل الجلسة − كل ما خُصم منه)، بحد أدنى صفر. الباقي القديم لا يدخل هنا.
func owedOpenSQL(sessionRef string) string {
	return `(SELECT COALESCE(SUM(CASE WHEN x.inc > x.pay THEN x.inc - x.pay ELSE 0 END), 0) FROM (
		SELECT SUM(CASE WHEN ` + entryKindSQL("e") + ` = 'increase' THEN e.delta_minor ELSE 0 END) AS inc,
		       -SUM(CASE WHEN ` + entryKindSQL("e") + ` = 'decrease' AND e.drawer_effect_minor = 0 THEN e.delta_minor ELSE 0 END) AS pay
		FROM cash_customer_balance_entries e
		JOIN cash_customer_balances b ON b.id = e.balance_id
		WHERE e.session_id = ` + sessionRef + ` AND b.direction = 'owed_to_customer'
		GROUP BY e.balance_id) x)`
}

// sessionOwedOpenTotal يعيد الباقي المستحق الناشئ في هذه الجلسة ولم يُسلَّم بعد.
func sessionOwedOpenTotal(q Q, sessionID int64) (int64, error) {
	var total int64
	err := q.QueryRow(`SELECT `+owedOpenSQL("?")+``, sessionID).Scan(&total)
	return total, err
}

// sessionDebtsTotal صافي أثر الدَين داخل الجلسة على المتوقع: الدَين الجديد يخفضه،
// والباقي المستحق الناشئ فيها يرفعه حتى يُسلَّم.
func sessionDebtsTotal(q Q, sessionID int64) (int64, error) {
	var total int64
	err := q.QueryRow(`SELECT COALESCE(-SUM(e.drawer_effect_minor), 0) - `+owedOpenSQL("?")+` FROM cash_customer_balance_entries e
		WHERE e.session_id = ? AND `+entryKindSQL("e")+` = 'increase'`, sessionID, sessionID).Scan(&total)
	return total, err
}

func insertCorrection(q Q, entity string, entityID, sessionID int64, before, after Snapshot, reason string) error {
	bj, err := json.Marshal(before)
	if err != nil {
		return err
	}
	aj, err := json.Marshal(after)
	if err != nil {
		return err
	}
	_, err = q.Exec(`INSERT INTO cash_corrections(entity, entity_id, session_id, before_json, after_json, reason, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?)`, entity, entityID, sessionID, string(bj), string(aj), reason, nowISO())
	return err
}

// ---------- تجميعات الأيام والتقارير ----------

type aggRow struct {
	id         int64
	label      string
	status     string
	at         string
	expTotal   int64
	payTotal   int64
	debtTotal  int64
	hasClosing bool
	paper      int64
	counted    int64
	includes   bool
	reason     string
	note       string
	corrCount  int
	diff       int64
	diffStatus calc.Status
}

// loadAggs يجمع الجلسات في فترة (بحسب وقت الإغلاق، أو وقت الفتح للمفتوحة) مع مجاميعها.
func loadAggs(q Q, from, to string) ([]aggRow, error) {
	rows, err := q.Query(`SELECT s.id, s.label, s.status, COALESCE(s.closed_at, s.opened_at),
		COALESCE((SELECT SUM(e.amount_minor) FROM cash_expenses e WHERE e.session_id = s.id), 0),
		COALESCE((SELECT -SUM(b.drawer_effect_minor) FROM cash_customer_balance_entries b WHERE b.session_id = s.id AND COALESCE((SELECT o.kind FROM cash_customer_balance_entries o WHERE o.id = b.corrects_entry_id), b.kind) <> 'increase'), 0),
		COALESCE((SELECT -SUM(b.drawer_effect_minor) FROM cash_customer_balance_entries b WHERE b.session_id = s.id AND COALESCE((SELECT o.kind FROM cash_customer_balance_entries o WHERE o.id = b.corrects_entry_id), b.kind) = 'increase'), 0),
		CASE WHEN c.id IS NULL THEN 0 ELSE 1 END,
		COALESCE(c.paper_minor, 0), COALESCE(c.counted_minor, 0), COALESCE(c.sheet_includes_expenses, 0),
		COALESCE(c.shortage_reason, ''), COALESCE(c.note, ''),
		(SELECT COUNT(*) FROM cash_corrections r WHERE r.session_id = s.id)
		FROM cash_sessions s LEFT JOIN cash_closings c ON c.session_id = s.id
		WHERE COALESCE(s.closed_at, s.opened_at) >= ? AND COALESCE(s.closed_at, s.opened_at) < ?
		ORDER BY COALESCE(s.closed_at, s.opened_at) DESC, s.id DESC`, from, to)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []aggRow{}
	for rows.Next() {
		var a aggRow
		var hc, inc int
		if err := rows.Scan(&a.id, &a.label, &a.status, &a.at, &a.expTotal, &a.payTotal, &a.debtTotal, &hc, &a.paper, &a.counted, &inc,
			&a.reason, &a.note, &a.corrCount); err != nil {
			return nil, err
		}
		a.hasClosing = hc == 1
		a.includes = inc == 1
		out = append(out, a)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	// إغلاق النتائج أولاً ثم الاستعلامات الإضافية: لا تُنفَّذ استعلامات داخل حلقة قراءة مفتوحة
	rows.Close()
	for i := range out {
		a := &out[i]
		owed, oerr := sessionOwedOpenTotal(q, a.id)
		if oerr != nil {
			return nil, oerr
		}
		a.debtTotal -= owed
		if a.hasClosing {
			r := calc.Compute(a.paper, a.expTotal, a.payTotal, a.debtTotal, a.counted, a.includes)
			a.diff = r.DiffMinor
			a.diffStatus = r.Status
		}
	}
	return out, nil
}

func summarizeDays(aggs []aggRow) []DaySummary {
	byDate := map[string]*DaySummary{}
	for _, a := range aggs {
		d := localDate(a.at)
		ds := byDate[d]
		if ds == nil {
			ds = &DaySummary{Date: d}
			byDate[d] = ds
		}
		ds.SessionCount++
		ds.ExpensesMinor += a.expTotal
		ds.CorrectionCount += a.corrCount
		if a.status == "open" {
			ds.HasOpen = true
		} else {
			ds.ClosedCount++
		}
		if a.hasClosing {
			if a.diff < 0 {
				ds.ShortageMinor += -a.diff
			} else if a.diff > 0 {
				ds.SurplusMinor += a.diff
			}
		}
	}
	out := make([]DaySummary, 0, len(byDate))
	for _, v := range byDate {
		out = append(out, *v)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Date > out[j].Date })
	return out
}
