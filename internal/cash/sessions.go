package cash

import (
	"database/sql"
	"errors"

	"warehouse-app/internal/cash/calc"
	"warehouse-app/internal/db"
)

type CashSessionService struct{ base }

func NewCashSessionService(m *db.Manager) *CashSessionService { return &CashSessionService{base{m}} }

// Current يعيد الجلسة المفتوحة، أو null إن لم توجد.
func (s *CashSessionService) Current() (*SessionDTO, error) {
	return loadOpenSession(s.m.DB())
}

// LastClosed يعيد آخر جلسة مغلقة، أو null.
func (s *CashSessionService) LastClosed() (*SessionDTO, error) {
	list, err := loadSessions(s.m.DB(), `WHERE status = 'closed'`, `closed_at DESC, id DESC LIMIT 1`)
	if err != nil || len(list) == 0 {
		return nil, err
	}
	return &list[0], nil
}

// Start يبدأ جلسة جديدة (يُرفض إن كانت هناك جلسة مفتوحة).
func (s *CashSessionService) Start(label string) (*SessionDTO, error) {
	label, err := cleanText(label, "اسم الجلسة", 60, false)
	if err != nil {
		return nil, err
	}
	tx, err := s.m.DB().Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	var n int
	if err := tx.QueryRow(`SELECT COUNT(*) FROM cash_sessions WHERE status = 'open'`).Scan(&n); err != nil {
		return nil, err
	}
	if n > 0 {
		return nil, errors.New("توجد جلسة مفتوحة بالفعل؛ أغلقها أولاً")
	}
	res, err := tx.Exec(`INSERT INTO cash_sessions(label, status, opened_at) VALUES (?, 'open', ?)`, label, nowISO())
	if err != nil {
		return nil, friendly(err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return loadOneSession(s.m.DB(), id)
}

func (s *CashSessionService) Get(id int64) (*SessionDTO, error) {
	return loadOneSession(s.m.DB(), id)
}

// Day يعيد جلسات فترة (عادةً يوم واحد) بالترتيب الزمني مع تفاصيلها.
// from شاملة و to غير شاملة، بصيغة ISO.
func (s *CashSessionService) Day(from, to string) ([]SessionDTO, error) {
	f, t, err := rangeBounds(from, to)
	if err != nil {
		return nil, err
	}
	return loadSessions(s.m.DB(),
		`WHERE COALESCE(closed_at, opened_at) >= ? AND COALESCE(closed_at, opened_at) < ?`,
		`COALESCE(closed_at, opened_at) ASC, id ASC`, f, t)
}

// Days يعيد ملخص كل يوم ضمن الفترة (الأحدث أولاً).
func (s *CashSessionService) Days(from, to string) ([]DaySummary, error) {
	f, t, err := rangeBounds(from, to)
	if err != nil {
		return nil, err
	}
	aggs, err := loadAggs(s.m.DB(), f, t)
	if err != nil {
		return nil, err
	}
	return summarizeDays(aggs), nil
}

// ---------- معاينة الإغلاق ----------

type PreviewInput struct {
	Paper     string `json:"paper"`
	Counted   string `json:"counted"`
	ClosingID int64  `json:"closingId"` // > 0 عند معاينة تصحيح إغلاق سابق، وإلا تُحسب على الجلسة المفتوحة
}

type PreviewDTO struct {
	Valid                 bool   `json:"valid"`
	Message               string `json:"message"`
	ExpensesMinor         int64  `json:"expensesMinor"`
	PayoutsMinor          int64  `json:"payoutsMinor"`
	DebtsMinor            int64  `json:"debtsMinor"`
	ExpectedMinor         int64  `json:"expectedMinor"`
	DiffMinor             int64  `json:"diffMinor"`
	Status                string `json:"status"`
	SheetIncludesExpenses bool   `json:"sheetIncludesExpenses"`
}

// Preview يحسب المتوقع والفرق قبل حفظ الإغلاق (المصدر الوحيد للمعادلة هو الخادم).
func (s *CashSessionService) Preview(in PreviewInput) (*PreviewDTO, error) {
	d := s.m.DB()
	digits := readDigits(d)
	out := &PreviewDTO{SheetIncludesExpenses: readSheetIncludes(d), Status: string(calc.Balanced)}

	if in.ClosingID > 0 {
		var sid int64
		var inc int
		err := d.QueryRow(`SELECT session_id, sheet_includes_expenses FROM cash_closings WHERE id = ?`, in.ClosingID).Scan(&sid, &inc)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("سجل الإغلاق غير موجود")
		}
		if err != nil {
			return nil, err
		}
		out.SheetIncludesExpenses = inc == 1
		if out.ExpensesMinor, err = sessionExpensesTotal(d, sid); err != nil {
			return nil, err
		}
		if out.PayoutsMinor, err = sessionPayoutsTotal(d, sid); err != nil {
			return nil, err
		}
		if out.DebtsMinor, err = sessionDebtsTotal(d, sid); err != nil {
			return nil, err
		}
	} else {
		var sid int64
		err := d.QueryRow(`SELECT id FROM cash_sessions WHERE status = 'open'`).Scan(&sid)
		switch {
		case err == nil:
			if out.ExpensesMinor, err = sessionExpensesTotal(d, sid); err != nil {
				return nil, err
			}
			if out.PayoutsMinor, err = sessionPayoutsTotal(d, sid); err != nil {
				return nil, err
			}
			if out.DebtsMinor, err = sessionDebtsTotal(d, sid); err != nil {
				return nil, err
			}
		case errors.Is(err, sql.ErrNoRows):
			// لا جلسة مفتوحة: المصروفات صفر
		default:
			return nil, err
		}
	}

	paper, perr := parseAmount(in.Paper, digits, true, "مبلغ الكشف")
	counted, cerr := parseAmount(in.Counted, digits, true, "المبلغ الفعلي")
	if perr != nil || cerr != nil {
		if in.Paper != "" && perr != nil {
			out.Message = perr.Error()
		} else if in.Counted != "" && cerr != nil {
			out.Message = cerr.Error()
		}
		return out, nil
	}
	r := calc.Compute(paper, out.ExpensesMinor, out.PayoutsMinor, out.DebtsMinor, counted, out.SheetIncludesExpenses)
	out.Valid = true
	out.ExpectedMinor = r.ExpectedMinor
	out.DiffMinor = r.DiffMinor
	out.Status = string(r.Status)
	return out, nil
}

// ---------- الإغلاق ----------

type CloseInput struct {
	Label          string `json:"label"`
	Paper          string `json:"paper"`   // المبلغ المكتوب في الكشف الورقي
	Counted        string `json:"counted"` // المبلغ الفعلي في الدرج
	ShortageReason string `json:"shortageReason"`
	Note           string `json:"note"`
}

// Close يغلق الجلسة الحالية: يحسب الفرق، ويشترط سبباً عند العجز، ثم يبدأ سجل صرف جديد فارغ.
// إن لم تكن هناك جلسة مفتوحة تُنشأ واحدة ثم تُغلق مباشرة.
func (s *CashSessionService) Close(in CloseInput) (*SessionDTO, error) {
	label, err := cleanText(in.Label, "اسم الجلسة", 60, false)
	if err != nil {
		return nil, err
	}
	reason, err := cleanText(in.ShortageReason, "سبب الفرق", 300, false)
	if err != nil {
		return nil, err
	}
	note, err := cleanText(in.Note, "الملاحظة", 300, false)
	if err != nil {
		return nil, err
	}

	tx, err := s.m.DB().Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	digits := readDigits(tx)
	paper, err := parseAmount(in.Paper, digits, true, "مبلغ الكشف")
	if err != nil {
		return nil, err
	}
	counted, err := parseAmount(in.Counted, digits, true, "المبلغ الفعلي")
	if err != nil {
		return nil, err
	}
	includes := readSheetIncludes(tx)

	// الإغلاق لا يفتح جلسة جديدة: إن لم توجد جلسة مفتوحة يُرفض قبل أي كتابة
	var sid int64
	err = tx.QueryRow(`SELECT id FROM cash_sessions WHERE status = 'open'`).Scan(&sid)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, errors.New("لا توجد جلسة مفتوحة للإغلاق")
	}
	if err != nil {
		return nil, friendly(err)
	}
	exp, err := sessionExpensesTotal(tx, sid)
	if err != nil {
		return nil, err
	}
	pay, err := sessionPayoutsTotal(tx, sid)
	if err != nil {
		return nil, err
	}
	debts, err := sessionDebtsTotal(tx, sid)
	if err != nil {
		return nil, err
	}
	r := calc.Compute(paper, exp, pay, debts, counted, includes)
	if r.Status == calc.Shortage && reason == "" {
		return nil, errors.New("سبب العجز مطلوب عند وجود نقص في الدرج")
	}
	if r.Status == calc.Balanced {
		reason = ""
	}

	now := nowISO()
	inc := 0
	if includes {
		inc = 1
	}
	if _, err := tx.Exec(`INSERT INTO cash_closings(session_id, paper_minor, counted_minor, sheet_includes_expenses,
		expenses_minor, payouts_minor, debts_minor, expected_minor, diff_minor, shortage_reason, note, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		sid, paper, counted, inc, r.ExpensesMinor, r.PayoutsMinor, r.DebtsMinor, r.ExpectedMinor, r.DiffMinor, reason, note, now); err != nil {
		return nil, friendly(err)
	}
	if _, err := tx.Exec(`UPDATE cash_sessions SET status = 'closed', closed_at = ?,
		label = CASE WHEN ? <> '' THEN ? ELSE label END WHERE id = ?`, now, label, label, sid); err != nil {
		return nil, friendly(err)
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return loadOneSession(s.m.DB(), sid)
}

// ---------- تصحيح الإغلاق ----------

type CorrectClosingInput struct {
	ClosingID      int64  `json:"closingId"`
	Paper          string `json:"paper"`
	Counted        string `json:"counted"`
	ShortageReason string `json:"shortageReason"`
	Note           string `json:"note"`
	Reason         string `json:"reason"` // سبب التصحيح (مطلوب)
}

// CorrectClosing يصحّح مبالغ الإغلاق مع حفظ القيم السابقة وسبب التصحيح في سجل التصحيحات.
func (s *CashSessionService) CorrectClosing(in CorrectClosingInput) (*SessionDTO, error) {
	newReason, err := cleanText(in.ShortageReason, "سبب الفرق", 300, false)
	if err != nil {
		return nil, err
	}
	newNote, err := cleanText(in.Note, "الملاحظة", 300, false)
	if err != nil {
		return nil, err
	}
	why, err := cleanText(in.Reason, "سبب التصحيح", 300, true)
	if err != nil {
		return nil, err
	}

	tx, err := s.m.DB().Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var (
		sid, oldPaper, oldCounted, oldDiff int64
		inc                                int
		oldReason, oldNote                 string
	)
	err = tx.QueryRow(`SELECT session_id, paper_minor, counted_minor, sheet_includes_expenses, diff_minor,
		shortage_reason, note FROM cash_closings WHERE id = ?`, in.ClosingID).
		Scan(&sid, &oldPaper, &oldCounted, &inc, &oldDiff, &oldReason, &oldNote)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, errors.New("سجل الإغلاق غير موجود")
	}
	if err != nil {
		return nil, err
	}

	digits := readDigits(tx)
	paper, err := parseAmount(in.Paper, digits, true, "مبلغ الكشف")
	if err != nil {
		return nil, err
	}
	counted, err := parseAmount(in.Counted, digits, true, "المبلغ الفعلي")
	if err != nil {
		return nil, err
	}
	exp, err := sessionExpensesTotal(tx, sid)
	if err != nil {
		return nil, err
	}
	pay, err := sessionPayoutsTotal(tx, sid)
	if err != nil {
		return nil, err
	}
	debts, err := sessionDebtsTotal(tx, sid)
	if err != nil {
		return nil, err
	}
	r := calc.Compute(paper, exp, pay, debts, counted, inc == 1)
	if r.Status == calc.Shortage && newReason == "" {
		return nil, errors.New("سبب العجز مطلوب عند وجود نقص في الدرج")
	}
	if r.Status == calc.Balanced {
		newReason = ""
	}
	if paper == oldPaper && counted == oldCounted && newReason == oldReason && newNote == oldNote {
		return nil, errors.New("لم يتغيّر أي شيء في الإغلاق")
	}

	before := Snapshot{PaperMinor: oldPaper, CountedMinor: oldCounted, DiffMinor: oldDiff, ShortageReason: oldReason, Note: oldNote}
	after := Snapshot{PaperMinor: paper, CountedMinor: counted, DiffMinor: r.DiffMinor, ShortageReason: newReason, Note: newNote}

	if _, err := tx.Exec(`UPDATE cash_closings SET paper_minor = ?, counted_minor = ?, expenses_minor = ?,
		payouts_minor = ?, debts_minor = ?, expected_minor = ?, diff_minor = ?, shortage_reason = ?, note = ? WHERE id = ?`,
		paper, counted, r.ExpensesMinor, r.PayoutsMinor, r.DebtsMinor, r.ExpectedMinor, r.DiffMinor, newReason, newNote, in.ClosingID); err != nil {
		return nil, friendly(err)
	}
	if err := insertCorrection(tx, "closing", in.ClosingID, sid, before, after, why); err != nil {
		return nil, friendly(err)
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return loadOneSession(s.m.DB(), sid)
}
