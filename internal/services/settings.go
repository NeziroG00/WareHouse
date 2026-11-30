package services

import (
	"errors"
	"strconv"

	"warehouse-app/internal/db"
)

type SettingsDTO struct {
	DateDisplay        string `json:"dateDisplay"` // gregorian | hijri | both
	DefaultWarnPercent int64  `json:"defaultWarnPercent"`
}

type SettingsService struct{ base }

func NewSettingsService(m *db.Manager) *SettingsService { return &SettingsService{base{m}} }

func (s *SettingsService) Get() (*SettingsDTO, error) {
	out := &SettingsDTO{DateDisplay: "gregorian", DefaultWarnPercent: 20}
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
	if in.DefaultWarnPercent < 0 || in.DefaultWarnPercent > 1000 {
		return errors.New("نسبة التحذير يجب أن تكون بين 0 و 1000")
	}
	d := s.m.DB()
	if _, err := d.Exec(`INSERT INTO settings(key, value) VALUES ('date_display', ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, in.DateDisplay); err != nil {
		return err
	}
	_, err := d.Exec(`INSERT INTO settings(key, value) VALUES ('default_warn_percent', ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, strconv.FormatInt(in.DefaultWarnPercent, 10))
	return err
}
