package cash

import (
	"errors"

	"warehouse-app/internal/db"
)

// إعدادات الصندوق (جدول settings المشترك بمفاتيح تبدأ بـ cash_).
// تاريخ العرض وعدد الخانات العشرية مشتركان مع المخزن.

type CashSettingsDTO struct {
	CurrencyLabel         string `json:"currencyLabel"`         // مثل: د.ل
	MinorDigits           int64  `json:"minorDigits"`           // للقراءة فقط (مشترك مع المخزن)
	SheetIncludesExpenses bool   `json:"sheetIncludesExpenses"` // هل الكشف الورقي يشمل خصم مصروفات الصندوق؟
}

type CashSettingsService struct{ base }

func NewCashSettingsService(m *db.Manager) *CashSettingsService { return &CashSettingsService{base{m}} }

func (s *CashSettingsService) Get() (*CashSettingsDTO, error) {
	d := s.m.DB()
	return &CashSettingsDTO{
		CurrencyLabel:         readSetting(d, "cash_currency_label", "د.ل"),
		MinorDigits:           int64(readDigits(d)),
		SheetIncludesExpenses: readSheetIncludes(d),
	}, nil
}

func upsertSetting(q Q, key, value string) error {
	_, err := q.Exec(`INSERT INTO settings(key, value) VALUES (?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, key, value)
	return err
}

func (s *CashSettingsService) Save(in CashSettingsDTO) error {
	label, err := cleanText(in.CurrencyLabel, "رمز العملة", 12, true)
	if err != nil {
		return errors.New(err.Error())
	}
	tx, err := s.m.DB().Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	inc := "0"
	if in.SheetIncludesExpenses {
		inc = "1"
	}
	for k, v := range map[string]string{
		"cash_currency_label":           label,
		"cash_sheet_includes_expenses": inc,
	} {
		if err := upsertSetting(tx, k, v); err != nil {
			return err
		}
	}
	return tx.Commit()
}
