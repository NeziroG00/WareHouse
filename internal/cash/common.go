// Package cash يحتوي خدمات الصندوق المكشوفة للواجهة عبر Wails.
package cash

import (
	"database/sql"
	"errors"
	"strconv"
	"strings"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"warehouse-app/internal/db"
	"warehouse-app/internal/money"
)

type base struct{ m *db.Manager }

// Q واجهة مشتركة بين *sql.DB و *sql.Tx.
type Q interface {
	Exec(query string, args ...any) (sql.Result, error)
	Query(query string, args ...any) (*sql.Rows, error)
	QueryRow(query string, args ...any) *sql.Row
}

const isoLayout = "2006-01-02T15:04:05Z"

func nowISO() string { return time.Now().UTC().Format(isoLayout) }

// pickSaveFile يفتح نافذة «حفظ باسم». يعيد "" إذا ألغى المستخدم.
func pickSaveFile(title, defaultName, filterName, pattern string) (string, error) {
	return application.Get().Dialog.SaveFile().
		SetMessage(title).
		SetFilename(defaultName).
		AddFilter(filterName, pattern).
		PromptForSingleSelection()
}

func friendly(err error) error {
	if err == nil {
		return nil
	}
	msg := err.Error()
	switch {
	case strings.Contains(msg, "لا يمكن حذف"):
		return errors.New("لا يمكن حذف السجلات بعد تدوينها؛ استخدم «تصحيح» بدلاً من ذلك")
	case strings.Contains(msg, "idx_cash_sessions_one_open"), strings.Contains(msg, "cash_sessions.status"):
		return errors.New("توجد جلسة مفتوحة بالفعل")
	case strings.Contains(msg, "CHECK constraint failed"):
		return errors.New("قيمة غير صالحة")
	}
	return err
}

func placeholders(n int) string {
	return strings.TrimSuffix(strings.Repeat("?,", n), ",")
}

// cleanText ينظّف نصاً ويتحقق من طوله.
func cleanText(s, label string, max int, required bool) (string, error) {
	s = strings.TrimSpace(s)
	if required && s == "" {
		return "", errors.New(label + " مطلوب")
	}
	if len([]rune(s)) > max {
		return "", errors.New(label + " طويل جداً")
	}
	return s, nil
}

// parseISO يقبل أي صيغة RFC3339 ويعيدها بصيغة القاعدة؛ النص الفارغ يعني «بلا حد».
func parseISO(s string) (string, error) {
	if s == "" {
		return "", nil
	}
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		return "", errors.New("تاريخ غير صالح")
	}
	return t.UTC().Format(isoLayout), nil
}

// rangeBounds يحوّل حدّي فترة (اختياريين) إلى قيم صالحة للمقارنة النصية.
func rangeBounds(from, to string) (string, string, error) {
	f, err := parseISO(from)
	if err != nil {
		return "", "", err
	}
	t, err := parseISO(to)
	if err != nil {
		return "", "", err
	}
	if f == "" {
		f = "0000-01-01T00:00:00Z"
	}
	if t == "" {
		t = "9999-12-31T23:59:59Z"
	}
	return f, t, nil
}

func localDate(iso string) string {
	t, err := time.Parse(time.RFC3339, iso)
	if err != nil {
		return ""
	}
	return t.Local().Format("2006-01-02")
}

func localDateTime(iso string) string {
	t, err := time.Parse(time.RFC3339, iso)
	if err != nil {
		return iso
	}
	return t.Local().Format("2006-01-02 15:04")
}

// ---------- الإعدادات الداخلية ----------

func readSetting(q Q, key, def string) string {
	var v string
	if err := q.QueryRow(`SELECT value FROM settings WHERE key = ?`, key).Scan(&v); err != nil {
		return def
	}
	return v
}

func readDigits(q Q) int {
	n, err := strconv.Atoi(readSetting(q, "cash_minor_digits", "3"))
	if err != nil || n < 0 || n > 4 {
		return 3
	}
	return n
}

func readSheetIncludes(q Q) bool { return readSetting(q, "cash_sheet_includes_expenses", "0") == "1" }

func (b base) digits() int { return readDigits(b.m.DB()) }

// parseAmount يحلّل مبلغاً مكتوباً. allowZero للتصحيح فقط (0 = ملغاة).
func parseAmount(s string, digits int, allowZero bool, label string) (int64, error) {
	v, err := money.Parse(s, digits)
	if err != nil {
		return 0, errors.New(label + ": " + err.Error())
	}
	if v == 0 && !allowZero {
		return 0, errors.New(label + " يجب أن يكون أكبر من صفر")
	}
	return v, nil
}

// ---------- نماذج النقل (DTOs) ----------

// Snapshot لقطة من سجل (مصروف أو إغلاق) قبل التصحيح أو بعده.
// الحقول غير المستخدمة لنوع السجل تبقى صفراً.
type Snapshot struct {
	AmountMinor    int64  `json:"amountMinor"`    // مصروف: المبلغ
	Purpose        string `json:"purpose"`        // مصروف: الغرض
	Note           string `json:"note"`           // مصروف وإغلاق: ملاحظة
	PaperMinor     int64  `json:"paperMinor"`     // إغلاق: مبلغ الكشف الورقي
	CountedMinor   int64  `json:"countedMinor"`   // إغلاق: المبلغ الفعلي
	DiffMinor      int64  `json:"diffMinor"`      // إغلاق: الفرق
	ShortageReason string `json:"shortageReason"` // إغلاق: سبب العجز
	CustomerName   string `json:"customerName"`   // مصروف: اسم الزبون
	CustomerPhone  string `json:"customerPhone"`  // مصروف: رقم الزبون
	RemainingMinor int64  `json:"remainingMinor"` // مصروف: المبلغ الباقي
}

type CorrectionDTO struct {
	ID           int64    `json:"id"`
	Entity       string   `json:"entity"` // expense | closing
	EntityID     int64    `json:"entityId"`
	SessionID    int64    `json:"sessionId"`
	SessionAt    string   `json:"sessionAt"`
	SessionLabel string   `json:"sessionLabel"`
	Reason       string   `json:"reason"`
	CreatedAt    string   `json:"createdAt"`
	Before       Snapshot `json:"before"`
	After        Snapshot `json:"after"`
}

type ExpenseDTO struct {
	ID                  int64           `json:"id"`
	SessionID           int64           `json:"sessionId"`
	AmountMinor         int64           `json:"amountMinor"`
	Purpose             string          `json:"purpose"`
	Note                string          `json:"note"`
	CreatedAt           string          `json:"createdAt"`
	Corrected           bool            `json:"corrected"`
	Voided              bool            `json:"voided"` // صُحّح إلى صفر = ملغاة
	OriginalAmountMinor int64           `json:"originalAmountMinor"`
	History             []CorrectionDTO `json:"history"`
	CustomerName        string          `json:"customerName"`
	CustomerPhone       string          `json:"customerPhone"`
	RemainingMinor      int64           `json:"remainingMinor"`
}

type ClosingDTO struct {
	ID                    int64           `json:"id"`
	SessionID             int64           `json:"sessionId"`
	PaperMinor            int64           `json:"paperMinor"`
	CountedMinor          int64           `json:"countedMinor"`
	SheetIncludesExpenses bool            `json:"sheetIncludesExpenses"`
	ExpensesMinor         int64           `json:"expensesMinor"` // الحالي (بعد أي تصحيح لمصروفات الجلسة)
	PayoutsMinor          int64           `json:"payoutsMinor"`  // تسديدات الباقي النقدية الحالية
	DebtsMinor            int64           `json:"debtsMinor"`
	ExpectedMinor         int64           `json:"expectedMinor"`
	DiffMinor             int64           `json:"diffMinor"`
	RecordedDiffMinor     int64           `json:"recordedDiffMinor"` // الفرق كما سُجّل عند الإغلاق/آخر تصحيح للإغلاق
	Stale                 bool            `json:"stale"`             // تغيّر الفرق لأن مصروفات صُحّحت بعد الإغلاق
	Status                string          `json:"status"`            // balanced | shortage | surplus
	ShortageReason        string          `json:"shortageReason"`
	Note                  string          `json:"note"`
	CreatedAt             string          `json:"createdAt"`
	Corrected             bool            `json:"corrected"`
	History               []CorrectionDTO `json:"history"`
}

// PayoutDTO تسليم باقي نقدي لزبون من درج الجلسة.
type PayoutDTO struct {
	EntryID             int64  `json:"entryId"`
	BalanceID           int64  `json:"balanceId"`
	CustomerName        string `json:"customerName"`
	CustomerPhone       string `json:"customerPhone"`
	PaidMinor           int64  `json:"paidMinor"`
	OriginalMinor       int64  `json:"originalMinor"`
	Corrected           bool   `json:"corrected"`
	Voided              bool   `json:"voided"`
	CorrectionReason    string `json:"correctionReason"`
	Reason              string `json:"reason"`
	CreatedAt           string `json:"createdAt"`
	SessionID           int64  `json:"sessionId"`
	Kind                string `json:"kind"`      // increase | decrease | correction
	Direction           string `json:"direction"` // customer_owes | owed_to_customer
	DeltaMinor          int64  `json:"deltaMinor"`
	DrawerEffectMinor   int64  `json:"drawerEffectMinor"` // موجب = دخل الدرج، سالب = خرج منه
	CorrectsEntryID     int64  `json:"correctsEntryId"`
	RemainingAfterMinor int64  `json:"remainingAfterMinor"`
}

type SessionDTO struct {
	ID            int64        `json:"id"`
	Label         string       `json:"label"`
	Status        string       `json:"status"` // open | closed
	OpenedAt      string       `json:"openedAt"`
	ClosedAt      string       `json:"closedAt"`
	ExpensesMinor int64        `json:"expensesMinor"`
	ExpenseCount  int          `json:"expenseCount"`
	Expenses      []ExpenseDTO `json:"expenses"`
	PayoutsMinor  int64        `json:"payoutsMinor"`
	DebtsMinor    int64        `json:"debtsMinor"`
	Payouts       []PayoutDTO  `json:"payouts"`
	Closing       *ClosingDTO  `json:"closing"`
}

type DaySummary struct {
	Date            string `json:"date"` // YYYY-MM-DD بتوقيت الجهاز
	SessionCount    int    `json:"sessionCount"`
	ClosedCount     int    `json:"closedCount"`
	HasOpen         bool   `json:"hasOpen"`
	ExpensesMinor   int64  `json:"expensesMinor"`
	ShortageMinor   int64  `json:"shortageMinor"` // مجموع العجز (قيمة موجبة)
	SurplusMinor    int64  `json:"surplusMinor"`
	CorrectionCount int    `json:"correctionCount"`
}
