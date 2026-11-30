package services

import (
	"errors"
	"time"

	"warehouse-app/internal/backup"
	"warehouse-app/internal/db"
)

type BackupStatus struct {
	Dir          string        `json:"dir"`
	LastBackupAt string        `json:"lastBackupAt"` // ISO UTC أو فارغ
	Files        []backup.File `json:"files"`
}

type BackupService struct{ base }

func NewBackupService(m *db.Manager) *BackupService { return &BackupService{base{m}} }

func (s *BackupService) Status() (*BackupStatus, error) {
	files := backup.List(s.m)
	st := &BackupStatus{Dir: backup.Dir(s.m), Files: files}
	if len(files) > 0 {
		st.LastBackupAt = files[0].CreatedAt
	}
	return st, nil
}

// Export يطلب من المستخدم مكان الحفظ (مثل فلاشة USB) ثم ينسخ القاعدة إليه.
// يعيد مسار الملف، أو "" إن ألغى المستخدم.
func (s *BackupService) Export() (string, error) {
	name := "warehouse-" + time.Now().Format("2006-01-02_1504") + ".db"
	dest, err := pickSaveFile("تصدير نسخة احتياطية", name, "نسخة احتياطية (*.db)", "*.db")
	if err != nil || dest == "" {
		return "", err
	}
	if err := s.m.SnapshotTo(dest); err != nil {
		return "", err
	}
	return dest, nil
}

// Restore يطلب ملف نسخة سابقة ويستبدل بها القاعدة الحالية.
// تُحفظ نسخة أمان من الوضع الحالي قبل الاستبدال. يعيد مسار الملف المستعاد أو "".
func (s *BackupService) Restore() (string, error) {
	src, err := pickOpenFile("اختر نسخة احتياطية للاستعادة")
	if err != nil || src == "" {
		return "", err
	}
	safety, err := backup.SafetyCopy(s.m)
	if err != nil {
		return "", errors.New("تعذّر حفظ نسخة أمان قبل الاستعادة: " + err.Error())
	}
	if err := s.m.Replace(src); err != nil {
		_ = s.m.Replace(safety) // محاولة الرجوع للوضع السابق
		return "", err
	}
	return src, nil
}
