package cash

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
	EntryID          int64  `json:"entryId"`
	BalanceID        int64  `json:"balanceId"`
	CustomerName     string `json:"customerName"`
	CustomerPhone    string `json:"customerPhone"`
	PaidMinor        int64  `json:"paidMinor"`
	OriginalMinor    int64  `json:"originalMinor"`
	Corrected        bool   `json:"corrected"`
	Voided           bool   `json:"voided"`
	CorrectionReason string `json:"correctionReason"`
	Reason           string `json:"reason"`
	CreatedAt        string `json:"createdAt"`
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
