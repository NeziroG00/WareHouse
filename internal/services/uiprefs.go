package services

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
)

// uiPrefsPath ملف إعدادات الواجهة المنفصل عن قاعدة البيانات، داخل إعدادات المستخدم.
func uiPrefsPath() (string, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(base, "WareHouse", "ui-settings.json"), nil
}

// UIPrefs يعيد محتوى ملف الإعدادات كنص JSON، أو {} إن لم يوجد أو تلف.
func (s *BackupService) UIPrefs() string {
	p, err := uiPrefsPath()
	if err != nil {
		return "{}"
	}
	b, err := os.ReadFile(p)
	if err != nil || !json.Valid(b) {
		return "{}"
	}
	return string(b)
}

// SetUIPrefs يحفظ إعدادات الواجهة في ملفها المنفصل بكتابة آمنة.
func (s *BackupService) SetUIPrefs(data string) error {
	if !json.Valid([]byte(data)) {
		return errors.New("إعدادات الواجهة غير صالحة")
	}
	p, err := uiPrefsPath()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	tmp := p + ".tmp"
	if err := os.WriteFile(tmp, []byte(data), 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, p)
}
