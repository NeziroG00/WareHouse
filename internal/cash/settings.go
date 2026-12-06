package cash

import (
	"errors"
	"strconv"

	"warehouse-app/internal/db"
)

// إعدادات الصندوق (جدول settings المشترك بمفاتيح تبدأ بـ cash_).
// تاريخ العرض وعدد الخانات العشرية مشتركان مع المخزن.

type CashSettingsDTO struct {
	CurrencyLabel         string `json:"currencyLabel"`         // مثل: د.ل
	MinorDigits           int64  `json:"minorDigits"`           // إعداد خاص بالصندوق
	DateDisplay           string `json:"dateDisplay"`           // gregorian | hijri | both
	TimeFormat            string `json:"timeFormat"`            // 24 | 12
	SheetIncludesExpenses bool   `json:"sheetIncludesExpenses"` // هل الكشف الورقي يشمل خصم مصروفات الصندوق؟
}

type CashSettingsService struct{ base }

func NewCashSettingsService(m *db.Manager) *CashSettingsService { return &CashSettingsService{base{m}} }

func (s *CashSettingsService) Get() (*CashSettingsDTO, error) {
	d := s.m.DB()
	dateDisplay := readSetting(d, "cash_date_display", "gregorian")
	if dateDisplay != "gregorian" && dateDisplay != "hijri" && dateDisplay != "both" {
		dateDisplay = "gregorian"
	}
	timeFormat := readSetting(d, "cash_time_format", "24")
	if timeFormat != "12" && timeFormat != "24" {
		timeFormat = "24"
	}
	minorDigits, err := strconv.Atoi(readSetting(d, "cash_minor_digits", "3"))
	if err != nil || minorDigits < 0 || minorDigits > 4 {
		minorDigits = 3
	}
	return &CashSettingsDTO{
		CurrencyLabel:         readSetting(d, "cash_currency_label", "د.ل"),
		MinorDigits:           int64(minorDigits),
		DateDisplay:           dateDisplay,
		TimeFormat:            timeFormat,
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
	if in.MinorDigits < 0 || in.MinorDigits > 4 {
		return errors.New("عدد الخانات العشرية يجب أن يكون بين 0 و 4")
	}
	if in.DateDisplay != "gregorian" && in.DateDisplay != "hijri" && in.DateDisplay != "both" {
		return errors.New("خيار عرض تاريخ الصندوق غير صالح")
	}
	if in.TimeFormat != "12" && in.TimeFormat != "24" {
		return errors.New("تنسيق ساعة الصندوق غير صالح")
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
		"cash_currency_label":          label,
		"cash_sheet_includes_expenses": inc,
		"cash_date_display":            in.DateDisplay,
		"cash_time_format":             in.TimeFormat,
		"cash_minor_digits":            strconv.FormatInt(in.MinorDigits, 10),
	} {
		if err := upsertSetting(tx, k, v); err != nil {
			return err
		}
	}
	return tx.Commit()
}
