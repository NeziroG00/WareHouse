package services

import (
	"database/sql"
	"encoding/json"
	"errors"
	"strconv"

	"warehouse-app/internal/db"
)

const (
	templateKey      = "report_template"
	maxTemplateBytes = 12 << 20 // الشعار والخلفية مضمّنان داخل القالب كصور
)

// validateTemplate يتأكد أن القالب JSON سليم وبحجم معقول. محتواه تتحقق منه الواجهة.
func validateTemplate(js string) error {
	if len(js) > maxTemplateBytes {
		return errors.New("القالب كبير جداً؛ استخدم صورة خلفية أصغر")
	}
	if !json.Valid([]byte(js)) {
		return errors.New("القالب غير صالح")
	}
	return nil
}

// GetTemplate يعيد القالب المحفوظ كنص JSON، أو "" إن لم يُحفظ قالب بعد.
func (s *SettingsService) GetTemplate() (string, error) {
	var v string
	err := s.m.DB().QueryRow(`SELECT value FROM settings WHERE key = ?`, templateKey).Scan(&v)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return v, err
}

// SaveTemplate يحفظ القالب (نص JSON). النص الفارغ يعيد القالب إلى الافتراضي.
func (s *SettingsService) SaveTemplate(js string) error {
	if js == "" {
		_, err := s.m.DB().Exec(`DELETE FROM settings WHERE key = ?`, templateKey)
		return err
	}
	if err := validateTemplate(js); err != nil {
		return err
	}
	_, err := s.m.DB().Exec(`INSERT INTO settings(key, value) VALUES (?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, templateKey, js)
	return err
}

type SettingsDTO struct {
	DateDisplay        string `json:"dateDisplay"` // gregorian | hijri | both
	TimeFormat         string `json:"timeFormat"`  // 24 | 12
	DefaultWarnPercent int64  `json:"defaultWarnPercent"`
}

type SettingsService struct{ base }

func NewSettingsService(m *db.Manager) *SettingsService { return &SettingsService{base{m}} }

func (s *SettingsService) Get() (*SettingsDTO, error) {
	out := &SettingsDTO{DateDisplay: "gregorian", TimeFormat: "24", DefaultWarnPercent: 20}
	rows, err := s.m.DB().Query(`SELECT key, value FROM settings`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var k, v string
		if err := rows.Scan(&k, &v); err != nil {
			return nil, err
		}
		switch k {
		case "date_display":
			out.DateDisplay = v
		case "stock_time_format":
			if v == "12" || v == "24" {
				out.TimeFormat = v
			}
		case "default_warn_percent":
			if n, err := strconv.ParseInt(v, 10, 64); err == nil {
				out.DefaultWarnPercent = n
			}
		}
	}
	return out, rows.Err()
}

func (s *SettingsService) Save(in SettingsDTO) error {
	switch in.DateDisplay {
	case "gregorian", "hijri", "both":
	default:
		return errors.New("خيار عرض التاريخ غير صالح")
	}
	if in.TimeFormat != "12" && in.TimeFormat != "24" {
		return errors.New("تنسيق الساعة غير صالح")
	}
	if in.DefaultWarnPercent < 0 || in.DefaultWarnPercent > 1000 {
		return errors.New("نسبة التحذير يجب أن تكون بين 0 و 1000")
	}
	d := s.m.DB()
	if _, err := d.Exec(`INSERT INTO settings(key, value) VALUES ('date_display', ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, in.DateDisplay); err != nil {
		return err
	}
	if _, err := d.Exec(`INSERT INTO settings(key, value) VALUES ('stock_time_format', ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, in.TimeFormat); err != nil {
		return err
	}
	_, err := d.Exec(`INSERT INTO settings(key, value) VALUES ('default_warn_percent', ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, strconv.FormatInt(in.DefaultWarnPercent, 10))
	return err
}
