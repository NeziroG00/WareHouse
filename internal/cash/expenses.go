package cash

import (
	"database/sql"
	"encoding/json"
	"errors"
	"strings"

	"warehouse-app/internal/db"
)

type CashExpenseService struct{ base }

func NewCashExpenseService(m *db.Manager) *CashExpenseService { return &CashExpenseService{base{m}} }

type ExpenseInput struct {
	Amount        string `json:"amount"`
	Purpose       string `json:"purpose"`
	Note          string `json:"note"`
	CustomerName  string `json:"customerName"`
	CustomerPhone string `json:"customerPhone"`
	Remaining     string `json:"remaining"`
}

// Add يسجّل مبلغاً خرج من الدرج في الجلسة المفتوحة (وتُنشأ جلسة جديدة إن لم توجد).
func (s *CashExpenseService) Add(in ExpenseInput) (*ExpenseDTO, error) {
	purpose, err := cleanText(in.Purpose, "الغرض", 100, true)
	if err != nil {
		return nil, err
	}
	note, err := cleanText(in.Note, "الملاحظة", 300, false)
	if err != nil {
		return nil, err
	}
	customerName, err := cleanText(in.CustomerName, "اسم الزبون", 100, false)
	if err != nil {
		return nil, err
	}
	customerPhone, err := cleanText(in.CustomerPhone, "رقم الزبون", 50, false)
	if err != nil {
		return nil, err
	}

	tx, err := s.m.DB().Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	digits := readDigits(tx)
	amount, err := parseAmount(in.Amount, digits, false, "المبلغ")
	if err != nil {
		return nil, err
	}
	remaining := int64(0)
	if strings.TrimSpace(in.Remaining) != "" {
		remaining, err = parseAmount(in.Remaining, digits, true, "المبلغ الباقي")
		if err != nil {
			return nil, err
		}
	}
	sid, err := openSessionID(tx)
	if err != nil {
		return nil, friendly(err)
	}
	now := nowISO()
	res, err := tx.Exec(`INSERT INTO cash_expenses(session_id, amount_minor, purpose, note, customer_name, customer_phone, remaining_minor, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, sid, amount, purpose, note, customerName, customerPhone, remaining, now)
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
	return &ExpenseDTO{
		ID: id, SessionID: sid, AmountMinor: amount, Purpose: purpose, Note: note,
		CustomerName: customerName, CustomerPhone: customerPhone, RemainingMinor: remaining, CreatedAt: now,
		OriginalAmountMinor: amount, History: []CorrectionDTO{},
	}, nil
}

type CorrectExpenseInput struct {
	ID            int64  `json:"id"`
	Amount        string `json:"amount"` // 0 يعني إلغاء المصروف (يبقى ظاهراً كـ «ملغاة»)
	Purpose       string `json:"purpose"`
	Note          string `json:"note"`
	CustomerName  string `json:"customerName"`
	CustomerPhone string `json:"customerPhone"`
	Remaining     string `json:"remaining"`
	Reason        string `json:"reason"` // سبب التصحيح (مطلوب)
}

// Correct يصحّح مصروفاً مسجلاً: لا حذف، وتبقى القيم القديمة وسبب التصحيح محفوظة وظاهرة.
func (s *CashExpenseService) Correct(in CorrectExpenseInput) (*ExpenseDTO, error) {
	purpose, err := cleanText(in.Purpose, "الغرض", 100, true)
	if err != nil {
		return nil, err
	}
	note, err := cleanText(in.Note, "الملاحظة", 300, false)
	if err != nil {
		return nil, err
	}
	customerName, err := cleanText(in.CustomerName, "اسم الزبون", 100, false)
	if err != nil {
		return nil, err
	}
	customerPhone, err := cleanText(in.CustomerPhone, "رقم الزبون", 50, false)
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

	amount, err := parseAmount(in.Amount, readDigits(tx), true, "المبلغ")
	if err != nil {
		return nil, err
	}
	remaining := int64(0)
	if strings.TrimSpace(in.Remaining) != "" {
		remaining, err = parseAmount(in.Remaining, readDigits(tx), true, "المبلغ الباقي")
		if err != nil {
			return nil, err
		}
	}
	var (
		sid, oldAmount, oldRemaining                           int64
		oldPurpose, oldNote, oldCustomerName, oldCustomerPhone string
	)
	err = tx.QueryRow(`SELECT session_id, amount_minor, purpose, note, customer_name, customer_phone, remaining_minor
		FROM cash_expenses WHERE id = ?`, in.ID).
		Scan(&sid, &oldAmount, &oldPurpose, &oldNote, &oldCustomerName, &oldCustomerPhone, &oldRemaining)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, errors.New("المصروف غير موجود")
	}
	if err != nil {
		return nil, err
	}
	// مصروف جلسة مغلقة: التصحيح للوضع الإداري أو لمن منحه المدير الإذن فقط، حتى لا يتغيّر إغلاق محفوظ دون علم
	var closedAt sql.NullString
	if err := tx.QueryRow(`SELECT closed_at FROM cash_sessions WHERE id = ?`, sid).Scan(&closedAt); err != nil {
		return nil, err
	}
	if closedAt.Valid && !CorrectClosedAllowed(tx) {
		return nil, errors.New("لا يمكن تصحيح مصروف بعد إغلاق جلسته إلا من الوضع الإداري أو بإذن من المدير")
	}
	if amount == oldAmount && purpose == oldPurpose && note == oldNote &&
		customerName == oldCustomerName && customerPhone == oldCustomerPhone && remaining == oldRemaining {
		return nil, errors.New("لم يتغيّر أي شيء في المصروف")
	}

	before := Snapshot{AmountMinor: oldAmount, Purpose: oldPurpose, Note: oldNote,
		CustomerName: oldCustomerName, CustomerPhone: oldCustomerPhone, RemainingMinor: oldRemaining}
	after := Snapshot{AmountMinor: amount, Purpose: purpose, Note: note,
		CustomerName: customerName, CustomerPhone: customerPhone, RemainingMinor: remaining}
	if _, err := tx.Exec(`UPDATE cash_expenses SET amount_minor = ?, purpose = ?, note = ?, customer_name = ?, customer_phone = ?, remaining_minor = ? WHERE id = ?`,
		amount, purpose, note, customerName, customerPhone, remaining, in.ID); err != nil {
		return nil, friendly(err)
	}
	// الإغلاق المحفوظ يُعاد حسابه بعد أي تغيير على مصروف جلسة مغلقة، حتى يطابق المصروفات الفعلية
	if closedAt.Valid {
		if err := recomputeClosing(tx, sid); err != nil {
			return nil, err
		}
	}
	if err := insertCorrection(tx, "expense", in.ID, sid, before, after, why); err != nil {
		return nil, friendly(err)
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}

	sess, err := loadOneSession(s.m.DB(), sid)
	if err != nil {
		return nil, err
	}
	for i := range sess.Expenses {
		if sess.Expenses[i].ID == in.ID {
			return &sess.Expenses[i], nil
		}
	}
	return nil, errors.New("المصروف غير موجود")
}

// Purposes يعيد الأغراض الأكثر استخداماً (للاقتراح السريع عند الكتابة).
func (s *CashExpenseService) Purposes() ([]string, error) {
	rows, err := s.m.DB().Query(`SELECT purpose FROM cash_expenses WHERE amount_minor > 0
		GROUP BY purpose ORDER BY COUNT(*) DESC, MAX(created_at) DESC LIMIT 30`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []string{}
	for rows.Next() {
		var p string
		if err := rows.Scan(&p); err != nil {
			return nil, err
		}
		out = append(out, p)
	}
	return out, rows.Err()
}

// ---------- سجل التصحيحات ----------

type CashCorrectionService struct{ base }

func NewCashCorrectionService(m *db.Manager) *CashCorrectionService {
	return &CashCorrectionService{base{m}}
}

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
