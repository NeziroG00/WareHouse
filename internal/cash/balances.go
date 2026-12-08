package cash

import (
	"database/sql"
	"errors"
	"strings"

	"warehouse-app/internal/db"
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
}

type CustomerBalanceDTO struct {
	ID             int64                     `json:"id"`
	CustomerName   string                    `json:"customerName"`
	CustomerPhone  string                    `json:"customerPhone"`
	RemainingMinor int64                     `json:"remainingMinor"`
	UpdatedAt      string                    `json:"updatedAt"`
	Entries        []CustomerBalanceEntryDTO `json:"entries"`
}

type BalanceAdjustInput struct {
	ID            int64  `json:"id"`
	CustomerName  string `json:"customerName"`
	CustomerPhone string `json:"customerPhone"`
	Amount        string `json:"amount"`
	Kind          string `json:"kind"` // increase | decrease | set
	Reason        string `json:"reason"`
}

// List يعيد أرصدة الزبائن مرتبة بالأحدث.
func (s *CashCustomerBalanceService) List() ([]CustomerBalanceDTO, error) {
	rows, err := s.m.DB().Query(`SELECT id, customer_name, customer_phone, remaining_minor, updated_at
		FROM cash_customer_balances ORDER BY updated_at DESC, id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []CustomerBalanceDTO{}
	for rows.Next() {
		var b CustomerBalanceDTO
		if err := rows.Scan(&b.ID, &b.CustomerName, &b.CustomerPhone, &b.RemainingMinor, &b.UpdatedAt); err != nil {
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
		rows, err = s.m.DB().Query(`SELECT id, balance_id, COALESCE(expense_id, 0), delta_minor, remaining_after_minor, reason, created_at
			FROM cash_customer_balance_entries WHERE balance_id = ? ORDER BY id DESC`, out[i].ID)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var e CustomerBalanceEntryDTO
			if err := rows.Scan(&e.ID, &e.BalanceID, &e.ExpenseID, &e.DeltaMinor, &e.RemainingAfterMinor, &e.Reason, &e.CreatedAt); err != nil {
				rows.Close()
				return nil, err
			}
			out[i].Entries = append(out[i].Entries, e)
		}
		rows.Close()
	}
	return out, nil
}

// Adjust يضيف أو ينقص أو يضبط الرصيد ويحفظ حركة بالمبلغ القديم والجديد.
func (s *CashCustomerBalanceService) Adjust(in BalanceAdjustInput) (*CustomerBalanceDTO, error) {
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
	amount, err := parseAmount(in.Amount, digits, true, "المبلغ")
	if err != nil {
		return nil, err
	}
	kind := strings.TrimSpace(in.Kind)
	if kind != "increase" && kind != "decrease" && kind != "set" {
		return nil, errors.New("نوع تعديل الرصيد غير صالح")
	}

	var (
		id        int64
		remaining int64
	)
	if in.ID > 0 {
		err = tx.QueryRow(`SELECT id, remaining_minor FROM cash_customer_balances WHERE id = ?`, in.ID).Scan(&id, &remaining)
		if errors.Is(err, sql.ErrNoRows) {
			return nil, errors.New("رصيد الزبون غير موجود")
		}
		if err != nil {
			return nil, err
		}
	} else {
		res, err := tx.Exec(`INSERT INTO cash_customer_balances(customer_name, customer_phone, remaining_minor)
			VALUES (?, ?, 0)`, name, phone)
		if err != nil {
			if strings.Contains(err.Error(), "idx_cash_customer_balances_identity") {
				err = tx.QueryRow(`SELECT id, remaining_minor FROM cash_customer_balances WHERE customer_name = ? AND customer_phone = ?`, name, phone).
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

	now := nowISO()
	if _, err := tx.Exec(`UPDATE cash_customer_balances SET remaining_minor = ?, customer_name = ?, customer_phone = ?, updated_at = ? WHERE id = ?`,
		remaining, name, phone, now, id); err != nil {
		return nil, err
	}
	if _, err := tx.Exec(`INSERT INTO cash_customer_balance_entries(balance_id, delta_minor, remaining_after_minor, reason, created_at)
		VALUES (?, ?, ?, ?, ?)`, id, delta, remaining, reason, now); err != nil {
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
