package services

import (
	_ "embed"
	"errors"
	"os"
)

// دليل الاستخدام مرفق مع البرنامج، ويُحفظ منه نسخة عند الطلب.
//
//go:embed guide.pdf
var guidePDF []byte

const guidePromptedKey = "guide_prompted"

// GuidePrompted يعيد true إن سبق أن عُرض على المستخدم سؤال حفظ الدليل.
func (s *BackupService) GuidePrompted() bool {
	var v string
	return s.m.DB().QueryRow(`SELECT value FROM settings WHERE key = ?`, guidePromptedKey).Scan(&v) == nil
}

// MarkGuidePrompted يسجّل أن السؤال عُرض، فلا يتكرر عند الفتح التالي.
func (s *BackupService) MarkGuidePrompted() error {
	_, err := s.m.DB().Exec(`INSERT INTO settings(key, value) VALUES (?, '1')
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, guidePromptedKey)
	return err
}

// SaveGuide يطلب مكان الحفظ وينسخ دليل الاستخدام إليه. يعيد المسار، أو "" إن ألغى المستخدم.
func (s *BackupService) SaveGuide() (string, error) {
	dest, err := pickSaveFile("حفظ دليل الاستخدام", "دليل-استخدام-البرنامج.pdf", "ملف PDF (*.pdf)", "*.pdf")
	if err != nil || dest == "" {
		return "", err
	}
	if err := os.WriteFile(dest, guidePDF, 0o644); err != nil {
		return "", errors.New("تعذّر حفظ الدليل: " + err.Error())
	}
	return dest, nil
}
