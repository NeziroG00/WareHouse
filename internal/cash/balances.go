package cash

import (
	"database/sql"
	"errors"
	"strings"

	"warehouse-app/internal/db"
	"warehouse-app/internal/trace"
)

// CashCustomerBalanceService يدير أرصدة الزبائن مستقلة عن مصروفات الجلسة.
type CashCustomerBalanceService struct{ base }

func NewCashCustomerBalanceService(m *db.Manager) *CashCustomerBalanceService {
	return &CashCustomerBalanceService{base{m}}
}

type CustomerBalanceEntryDTO struct {
	ID                  int64  `json:"id"`
	BalanceID           int64  `json:"balanceId"`
	ExpenseID           int64  `json:"expenseId"`
	DeltaMinor          int64  `json:"deltaMinor"`
	RemainingAfterMinor int64  `json:"remainingAfterMinor"`
	Reason              string `json:"reason"`
	CreatedAt           string `json:"createdAt"`
	Kind                string `json:"kind"`
	SessionID           int64  `json:"sessionId"`
	DrawerEffectMinor   int64  `json:"drawerEffectMinor"`
	CorrectsEntryID     int64  `json:"correctsEntryId"`
	PaidMinor           int64  `json:"paidMinor"`
	Corrected           bool   `json:"corrected"`
}

// اتجاه الرصيد: من يدين لمن.
const (
	dirCustomerOwes   = "customer_owes"    // دَين على الزبون: يدفع لنا
	dirOwedToCustomer = "owed_to_customer" // باقي للزبون: نحن ندفع له
)

type CustomerBalanceDTO struct {
	ID             int64                     `json:"id"`
	CustomerName   string                    `json:"customerName"`
	CustomerPhone  string                    `json:"customerPhone"`
	Direction      string                    `json:"direction"`
	RemainingMinor int64                     `json:"remainingMinor"`
	UpdatedAt      string                    `json:"updatedAt"`
	Entries        []CustomerBalanceEntryDTO `json:"entries"`
}

type BalanceAdjustInput struct {
	ID            int64  `json:"id"`
	CustomerName  string `json:"customerName"`
	CustomerPhone string `json:"customerPhone"`
	Amount        string `json:"amount"`
	Kind          string `json:"kind"`   // increase | decrease | set
	Method        string `json:"method"` // drawer | outside
	Reason        string `json:"reason"`
	Direction     string `json:"direction"`  // customer_owes | owed_to_customer (يُتجاهل عند تعديل رصيد موجود)
	UseSession    bool   `json:"useSession"` // true: تُسجَّل الحركة في جلسة الصندوق المفتوحة
}

// List يعيد أرصدة الزبائن مرتبة بالأحدث.
func (s *CashCustomerBalanceService) List() ([]CustomerBalanceDTO, error) {
	rows, err := s.m.DB().Query(`SELECT id, customer_name, customer_phone, remaining_minor, updated_at, direction
		FROM cash_customer_balances ORDER BY updated_at DESC, id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []CustomerBalanceDTO{}
	for rows.Next() {
		var b CustomerBalanceDTO
		if err := rows.Scan(&b.ID, &b.CustomerName, &b.CustomerPhone, &b.RemainingMinor, &b.UpdatedAt, &b.Direction); err != nil {
			return nil, err
		}
		b.Entries = []CustomerBalanceEntryDTO{}
		out = append(out, b)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	rows.Close()

	for i := range out {
		rows, err = s.m.DB().Query(`SELECT id, balance_id, COALESCE(expense_id, 0), delta_minor, remaining_after_minor, reason, created_at,
			kind, COALESCE(session_id, 0), drawer_effect_minor, COALESCE(corrects_entry_id, 0)
			FROM cash_customer_balance_entries WHERE balance_id = ? ORDER BY id DESC`, out[i].ID)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var e CustomerBalanceEntryDTO
			if err := rows.Scan(&e.ID, &e.BalanceID, &e.ExpenseID, &e.DeltaMinor, &e.RemainingAfterMinor, &e.Reason, &e.CreatedAt,
				&e.Kind, &e.SessionID, &e.DrawerEffectMinor, &e.CorrectsEntryID); err != nil {
				rows.Close()
				return nil, err
			}
			out[i].Entries = append(out[i].Entries, e)
		}
		rows.Close()
		finishEntries(out[i].Entries)
	}
	return out, nil
}

func finishEntries(list []CustomerBalanceEntryDTO) {
	sums := map[int64]int64{}
	counts := map[int64]int{}
	for _, e := range list {
		if e.CorrectsEntryID > 0 {
			sums[e.CorrectsEntryID] += e.DrawerEffectMinor
			counts[e.CorrectsEntryID]++
		}
	}
	for i := range list {
		e := &list[i]
		if e.Kind == "decrease" && e.SessionID > 0 {
			e.PaidMinor = -(e.DrawerEffectMinor + sums[e.ID])
			e.Corrected = counts[e.ID] > 0
		}
	}
}

// Adjust يضيف أو ينقص أو يضبط الرصيد ويحفظ حركة بالمبلغ القديم والجديد.
func (s *CashCustomerBalanceService) adjust(in BalanceAdjustInput) (*CustomerBalanceDTO, error) {
	name, err := cleanText(in.CustomerName, "اسم الزبون", 100, true)
	if err != nil {
		return nil, err
	}
	phone, err := cleanText(in.CustomerPhone, "رقم الهاتف", 50, false)
	if err != nil {
		return nil, err
	}
	reason, err := cleanText(in.Reason, "السبب", 300, false)
	if err != nil {
		return nil, err
	}

	tx, err := s.m.DB().Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	digits := readDigits(tx)
	// الإضافة والتسديد لا يقبلان الصفر (لا معنى له ولا يُنشئ قيداً فارغاً)، والتصحيح يبقى يقبله للإلغاء
	amount, err := parseAmount(in.Amount, digits, false, "المبلغ")
	if err != nil {
		return nil, err
	}
	kind := strings.TrimSpace(in.Kind)
	if kind != "increase" && kind != "decrease" && kind != "set" {
		return nil, errors.New("نوع تعديل الرصيد غير صالح")
	}
	method := strings.TrimSpace(in.Method)
	if method == "" {
		method = "drawer"
	}
	if method != "drawer" && method != "outside" {
		return nil, errors.New("طريقة التسديد غير صالحة")
	}

	direction := strings.TrimSpace(in.Direction)
	if direction == "" {
		direction = dirOwedToCustomer
	}
	if direction != dirCustomerOwes && direction != dirOwedToCustomer {
		return nil, errors.New("اتجاه الرصيد غير صالح")
	}

	var (
		id        int64
		remaining int64
		dir       string
	)
	// منع تكرار الاسم لزبونين مختلفين: الاسم يجب أن يشير إلى حساب واحد فقط
	if in.ID == 0 {
		phone, err = resolveCustomerPhone(tx, name, phone)
		if err != nil {
			return nil, err
		}
	}
	if in.ID > 0 {
		err = tx.QueryRow(`SELECT id, remaining_minor, direction FROM cash_customer_balances WHERE id = ?`, in.ID).Scan(&id, &remaining, &dir)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("رصيد الزبون غير موجود")
		}
		if err != nil {
			return nil, err
		}
	} else {
		dir = direction
		res, err := tx.Exec(`INSERT INTO cash_customer_balances(customer_name, customer_phone, remaining_minor, direction)
			VALUES (?, ?, 0, ?)`, name, phone, dir)
		if err != nil {
			if strings.Contains(err.Error(), "UNIQUE constraint failed") {
				err = tx.QueryRow(`SELECT id, remaining_minor FROM cash_customer_balances WHERE customer_name = ? AND customer_phone = ? AND direction = ?`, name, phone, dir).
					Scan(&id, &remaining)
				if err != nil {
					return nil, err
				}
			} else {
				return nil, friendly(err)
			}
		} else {
			id, err = res.LastInsertId()
			if err != nil {
				return nil, err
			}
		}
	}

	old := remaining
	switch kind {
	case "increase":
		remaining += amount
	case "decrease":
		if amount > remaining {
			return nil, errors.New("مبلغ التسديد أكبر من الرصيد الباقي")
		}
		remaining -= amount
	case "set":
		remaining = amount
	}
	delta := remaining - old

	var sessionArg any
	var drawerEffect int64
	// الدَين الجديد يُسجَّل في الجلسة المفتوحة إن طلب المستخدم ذلك، دون أن يمسّ الدرج
	// الحركة داخل الجلسة (زيادة أو تسوية خارج الدرج) تُربط بها حتى يُحسب الباقي المستحق في الإغلاق
	if in.UseSession && (kind == "increase" || kind == "decrease") {
		sid, err := openSessionID(tx)
		if err != nil {
			return nil, friendly(err)
		}
		sessionArg = sid
		// الدَين على الزبون داخل الجلسة يُحسب كمصروف: يخفض المتوقع في الدرج دون أن يخرج نقد
		if kind == "increase" && dir == dirCustomerOwes {
			drawerEffect = -amount
		}
	}
	if kind == "decrease" && method == "drawer" {
		if amount == 0 {
			return nil, errors.New("مبلغ التسديد يجب أن يكون أكبر من صفر")
		}
		sid, err := openSessionID(tx)
		if err != nil {
			return nil, friendly(err)
		}
		sessionArg = sid
		// باقي للزبون: التسليم يخرج من الدرج. دَين على الزبون: تسديده يدخل الدرج.
		drawerEffect = -amount
		if dir == dirCustomerOwes {
			drawerEffect = amount
		}
	}

	now := nowISO()
	if _, err := tx.Exec(`UPDATE cash_customer_balances SET remaining_minor = ?, customer_name = ?, customer_phone = ?, updated_at = ? WHERE id = ?`,
		remaining, name, phone, now, id); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(`INSERT INTO cash_customer_balance_entries(balance_id, delta_minor, remaining_after_minor, reason, created_at,
		kind, session_id, drawer_effect_minor) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		id, delta, remaining, reason, now, kind, sessionArg, drawerEffect); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}

	list, err := s.List()
	if err != nil {
		return nil, err
	}
	for i := range list {
		if list[i].ID == id {
			return &list[i], nil
		}
	}
	return nil, errors.New("تعذّر قراءة رصيد الزبون")
}

// CorrectPayout يصحّح تسديداً نقدياً دون حذفه ويعدّل الرصيد وأثر الدرج.
type CorrectPayoutInput struct {
	EntryID int64  `json:"entryId"`
	Amount  string `json:"amount"`
	Reason  string `json:"reason"`
}

func (s *CashCustomerBalanceService) correctPayout(in CorrectPayoutInput) (*CustomerBalanceDTO, error) {
	why, err := cleanText(in.Reason, "سبب التصحيح", 300, true)
	if err != nil {
		return nil, err
	}
	tx, err := s.m.DB().Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	newAmount, err := parseAmount(in.Amount, readDigits(tx), true, "المبلغ")
	if err != nil {
		return nil, err
	}

	var balanceID, sessionID, effect int64
	var kind string
	err = tx.QueryRow(`SELECT balance_id, COALESCE(session_id, 0), kind, drawer_effect_minor
		FROM cash_customer_balance_entries WHERE id = ?`, in.EntryID).Scan(&balanceID, &sessionID, &kind, &effect)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, errors.New("حركة التسديد غير موجودة")
	}
	if err != nil {
		return nil, err
	}
	if kind != "decrease" || sessionID == 0 {
		return nil, errors.New("يمكن تصحيح التسديدات النقدية المسجلة في جلسة فقط")
	}

	var corrSum, remaining int64
	if err := tx.QueryRow(`SELECT COALESCE(SUM(drawer_effect_minor), 0) FROM cash_customer_balance_entries WHERE corrects_entry_id = ?`, in.EntryID).Scan(&corrSum); err != nil {
		return nil, err
	}
	if err := tx.QueryRow(`SELECT remaining_minor FROM cash_customer_balances WHERE id = ?`, balanceID).Scan(&remaining); err != nil {
		return nil, err
	}

	var dir string
	if err := tx.QueryRow(`SELECT direction FROM cash_customer_balances WHERE id = ?`, balanceID).Scan(&dir); err != nil {
		return nil, err
	}
	// sgn = -1 لتسليم الباقي للزبون (خرج من الدرج)، و +1 لتسديد الدَين (دخل الدرج).
	sgn := int64(-1)
	if dir == dirCustomerOwes {
		sgn = 1
	}
	paid := sgn * (effect + corrSum)
	if newAmount == paid {
		return nil, errors.New("لم يتغيّر مبلغ التسديد")
	}
	d := paid - newAmount
	newRemaining := remaining + d
	if newRemaining < 0 {
		return nil, errors.New("مبلغ التسديد أكبر من الرصيد الباقي")
	}

	// أثر التصحيح على الدرج: يجعل الأثر الكلي للتسديد = newAmount بالإشارة الصحيحة
	corrEffect := d
	if sgn > 0 {
		corrEffect = -d
	}
	now := nowISO()
	if _, err := tx.Exec(`UPDATE cash_customer_balances SET remaining_minor = ?, updated_at = ? WHERE id = ?`, newRemaining, now, balanceID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(`INSERT INTO cash_customer_balance_entries(balance_id, delta_minor, remaining_after_minor, reason, created_at,
		kind, session_id, drawer_effect_minor, corrects_entry_id) VALUES (?, ?, ?, ?, ?, 'correction', ?, ?, ?)`,
		balanceID, d, newRemaining, why, now, sessionID, corrEffect, in.EntryID); err != nil {
		return nil, friendly(err)
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return s.balanceByID(balanceID)
}

// CorrectDebtInput يصحّح مبلغ دَين مسجّل (حركة زيادة) دون حذفه.
type CorrectDebtInput struct {
	EntryID int64  `json:"entryId"`
	Amount  string `json:"amount"`
	Reason  string `json:"reason"`
}

// CorrectDebt يعدّل مبلغ حركة دَين. الفرق يُسجَّل كحركة تصحيح مرتبطة بالأصل،
// فيتغيّر الرصيد أينما عُرض (شاشة الزبائن أو تقارير الجلسة) لأن الاثنين يقرآن الدفتر نفسه.
// الدَين لا يمسّ الدرج، لذلك لا يتغير أثر الجلسة النقدي.
func (s *CashCustomerBalanceService) correctDebt(in CorrectDebtInput) (*CustomerBalanceDTO, error) {
	why, err := cleanText(in.Reason, "سبب التصحيح", 300, true)
	if err != nil {
		return nil, err
	}
	tx, err := s.m.DB().Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	newAmount, err := parseAmount(in.Amount, readDigits(tx), true, "المبلغ")
	if err != nil {
		return nil, err
	}

	var balanceID, sessionID, origDelta, origEffect int64
	var kind string
	err = tx.QueryRow(`SELECT balance_id, COALESCE(session_id, 0), kind, delta_minor, drawer_effect_minor
		FROM cash_customer_balance_entries WHERE id = ?`, in.EntryID).Scan(&balanceID, &sessionID, &kind, &origDelta, &origEffect)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, errors.New("حركة الدَين غير موجودة")
	}
	if err != nil {
		return nil, err
	}
	if kind != "increase" {
		return nil, errors.New("يمكن تصحيح حركات الدَين فقط")
	}

	var corrSum, remaining int64
	if err := tx.QueryRow(`SELECT COALESCE(SUM(delta_minor), 0) FROM cash_customer_balance_entries WHERE corrects_entry_id = ?`, in.EntryID).Scan(&corrSum); err != nil {
		return nil, err
	}
	if err := tx.QueryRow(`SELECT remaining_minor FROM cash_customer_balances WHERE id = ?`, balanceID).Scan(&remaining); err != nil {
		return nil, err
	}

	effective := origDelta + corrSum
	if newAmount == effective {
		return nil, errors.New("لم يتغيّر مبلغ الدَين")
	}
	d := newAmount - effective
	newRemaining := remaining + d
	if newRemaining < 0 {
		return nil, errors.New("التصحيح يجعل الباقي أقل من صفر")
	}

	// دَين داخل الجلسة كان مصروفاً في الدرج: تصحيحه يغيّر أثره بالفرق نفسه
	corrEffect := int64(0)
	if origEffect != 0 {
		corrEffect = -d
	}
	var sid any
	if sessionID > 0 {
		sid = sessionID
	}
	now := nowISO()
	if _, err := tx.Exec(`UPDATE cash_customer_balances SET remaining_minor = ?, updated_at = ? WHERE id = ?`, newRemaining, now, balanceID); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(`INSERT INTO cash_customer_balance_entries(balance_id, delta_minor, remaining_after_minor, reason, created_at,
		kind, session_id, drawer_effect_minor, corrects_entry_id) VALUES (?, ?, ?, ?, ?, 'correction', ?, ?, ?)`,
		balanceID, d, newRemaining, why, now, sid, corrEffect, in.EntryID); err != nil {
		return nil, friendly(err)
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return s.balanceByID(balanceID)
}

// balanceByID يعيد رصيداً واحداً بحركاته.
func (s *CashCustomerBalanceService) balanceByID(id int64) (*CustomerBalanceDTO, error) {
	list, err := s.List()
	if err != nil {
		return nil, err
	}
	for i := range list {
		if list[i].ID == id {
			return &list[i], nil
		}
	}
	return nil, errors.New("تعذّر قراءة رصيد الزبون")
}

// RenameAccountInput تغيير اسم حساب ذمم موجود.
type RenameAccountInput struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}

// renameAccount يغيّر الاسم فقط: الرصيد والحركات والتاريخ تبقى مرتبطة بالمعرّف كما هي.
// لا يُسمح بتكرار الاسم لحساب آخر، والاسم يُقارن بعد الإزالة من الفراغ وبلا فرق حالة الأحرف.
func (s *CashCustomerBalanceService) renameAccount(in RenameAccountInput) (*CustomerBalanceDTO, error) {
	name := strings.TrimSpace(in.Name)
	if name == "" {
		return nil, errors.New("الاسم الجديد مطلوب")
	}
	if len([]rune(name)) > 80 {
		return nil, errors.New("الاسم طويل جداً، الحد 80 حرفاً")
	}
	tx, err := s.m.DB().Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var cur, phone string
	err = tx.QueryRow(`SELECT customer_name, customer_phone FROM cash_customer_balances WHERE id = ?`, in.ID).Scan(&cur, &phone)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, errors.New("الحساب غير موجود")
	}
	if err != nil {
		return nil, err
	}

	var clash int
	if err := tx.QueryRow(`SELECT COUNT(*) FROM cash_customer_balances
		WHERE LOWER(TRIM(customer_name)) = LOWER(?) AND id <> ?`, name, in.ID).Scan(&clash); err != nil {
		return nil, err
	}
	if clash > 0 {
		return nil, errors.New("هذا الاسم مستخدم لحساب آخر")
	}

	if _, err := tx.Exec(`UPDATE cash_customer_balances SET customer_name = ?,
		updated_at = strftime('%Y-%m-%dT%H:%M:%SZ','now') WHERE id = ?`, name, in.ID); err != nil {
		return nil, err
	}
	// يُسجَّل التغيير الفعلي فقط (إعادة الاسم نفسه لا تُدوَّن)، داخل المعاملة نفسها
	if cur != name {
		if _, err := tx.Exec(`INSERT INTO cash_customer_renames(balance_id, old_name, new_name, customer_phone) VALUES(?,?,?,?)`,
			in.ID, cur, name, phone); err != nil {
			return nil, err
		}
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return s.balanceByID(in.ID)
}

// RenameAccount يغيّر اسم حساب ذمم موجود مع الإبقاء على رصيده وحركاته.
func (s *CashCustomerBalanceService) RenameAccount(in RenameAccountInput) (*CustomerBalanceDTO, error) {
	r, err := s.renameAccount(in)
	trace.Record("balance.rename", in, summarize(r), err)
	return r, err
}

// SetDirectionInput يغيّر اتجاه حساب موجود (دَين على الزبون ↔ باقي للزبون).
type SetDirectionInput struct {
	ID        int64  `json:"id"`
	Direction string `json:"direction"`
}

// SetDirection يقلب اتجاه الحساب، ويقلب معه أثره على الدرج في حركاته، حتى تبقى الأرقام صحيحة.
// يُرفض التغيير إن كان للحساب حركات نقدية في جلسات مغلقة، لأن ذلك يغيّر تاريخاً محسوباً.
func (s *CashCustomerBalanceService) setDirection(in SetDirectionInput) (*CustomerBalanceDTO, error) {
	if in.Direction != dirCustomerOwes && in.Direction != dirOwedToCustomer {
		return nil, errors.New("اتجاه الحساب غير صالح")
	}
	tx, err := s.m.DB().Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	var cur, name, phone string
	err = tx.QueryRow(`SELECT direction, customer_name, customer_phone FROM cash_customer_balances WHERE id = ?`, in.ID).
		Scan(&cur, &name, &phone)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, errors.New("الحساب غير موجود")
	}
	if err != nil {
		return nil, err
	}
	if cur == in.Direction {
		return nil, errors.New("الحساب بهذا الاتجاه بالفعل")
	}

	var closedCash int
	if err := tx.QueryRow(`SELECT COUNT(*) FROM cash_customer_balance_entries e
		JOIN cash_sessions s ON s.id = e.session_id
		WHERE e.balance_id = ? AND e.drawer_effect_minor <> 0 AND s.status <> 'open'`, in.ID).Scan(&closedCash); err != nil {
		return nil, err
	}
	if closedCash > 0 {
		return nil, errors.New("لا يمكن تغيير اتجاه هذا الحساب لأن له حركات نقدية في جلسات مغلقة")
	}

	var clash int
	if err := tx.QueryRow(`SELECT COUNT(*) FROM cash_customer_balances
		WHERE customer_name = ? AND customer_phone = ? AND direction = ? AND id <> ?`, name, phone, in.Direction, in.ID).Scan(&clash); err != nil {
		return nil, err
	}
	if clash > 0 {
		return nil, errors.New("يوجد حساب آخر بنفس الاسم والرقم في الاتجاه المطلوب")
	}

	now := nowISO()
	if _, err := tx.Exec(`UPDATE cash_customer_balances SET direction = ?, updated_at = ? WHERE id = ?`, in.Direction, now, in.ID); err != nil {
		return nil, friendly(err)
	}
	// الحركة النقدية تنعكس: ما كان خروجاً للزبون يصبح دخولاً منه، والعكس
	if _, err := tx.Exec(`UPDATE cash_customer_balance_entries SET drawer_effect_minor = -drawer_effect_minor
		WHERE balance_id = ? AND drawer_effect_minor <> 0`, in.ID); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return s.balanceByID(in.ID)
}

// resolveCustomerPhone يمنع تكرار الاسم لزبونين مختلفين.
// إن طابق الاسم زبوناً واحداً ولم يُكتب رقم، يُؤخذ رقمه المسجّل. وإن كان الرقم مختلفاً يُرفض الحفظ.
func resolveCustomerPhone(tx *sql.Tx, name, phone string) (string, error) {
	rows, err := tx.Query(`SELECT DISTINCT customer_phone FROM cash_customer_balances WHERE LOWER(TRIM(customer_name)) = LOWER(?)`, name)
	if err != nil {
		return "", err
	}
	defer rows.Close()
	var phones []string
	for rows.Next() {
		var p string
		if err := rows.Scan(&p); err != nil {
			return "", err
		}
		phones = append(phones, strings.TrimSpace(p))
	}
	if err := rows.Err(); err != nil {
		return "", err
	}
	if len(phones) == 0 {
		return phone, nil
	}
	if phone == "" {
		if len(phones) == 1 {
			return phones[0], nil
		}
		return "", errors.New("يوجد أكثر من زبون بهذا الاسم. أدخل رقم الهاتف لتمييز الزبون المقصود")
	}
	for _, p := range phones {
		if p == phone {
			return phone, nil
		}
	}
	return "", errors.New("هذا الاسم مستخدم لزبون آخر برقم مختلف. غيّر الاسم أو اختر الزبون الموجود من القائمة")
}

// summarize يختصر الحساب للسجل: المعرّف والاتجاه والرصيد بعد العملية.
func summarize(b *CustomerBalanceDTO) any {
	if b == nil {
		return nil
	}
	return map[string]any{"id": b.ID, "direction": b.Direction, "remainingMinor": b.RemainingMinor}
}

// الواجهات العامة تكتب كل عملية في سجل التتبع، ثم تعيد النتيجة كما هي.
func (s *CashCustomerBalanceService) Adjust(in BalanceAdjustInput) (*CustomerBalanceDTO, error) {
	r, err := s.adjust(in)
	trace.Record("balance.adjust", in, summarize(r), err)
	return r, err
}

func (s *CashCustomerBalanceService) CorrectPayout(in CorrectPayoutInput) (*CustomerBalanceDTO, error) {
	r, err := s.correctPayout(in)
	trace.Record("balance.correctPayout", in, summarize(r), err)
	return r, err
}

func (s *CashCustomerBalanceService) CorrectDebt(in CorrectDebtInput) (*CustomerBalanceDTO, error) {
	r, err := s.correctDebt(in)
	trace.Record("balance.correctDebt", in, summarize(r), err)
	return r, err
}

func (s *CashCustomerBalanceService) SetDirection(in SetDirectionInput) (*CustomerBalanceDTO, error) {
	r, err := s.setDirection(in)
	trace.Record("balance.setDirection", in, summarize(r), err)
	return r, err
}
