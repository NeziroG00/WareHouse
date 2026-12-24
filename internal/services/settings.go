package services

import (
	"database/sql"
	"encoding/json"
	"errors"
	"strconv"
	"sync"
	"time"

	"golang.org/x/crypto/bcrypt"

	"warehouse-app/internal/backup"
	"warehouse-app/internal/cash"
	"warehouse-app/internal/db"
)

// ---------- الإعدادات والقالب ----------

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

// ---------- النسخ الاحتياطي ----------

type BackupStatus struct {
	Dir            string        `json:"dir"`
	LastBackupAt   string        `json:"lastBackupAt"` // ISO UTC أو فارغ
	Files          []backup.File `json:"files"`
	SecondaryDir   string        `json:"secondaryDir"`   // فارغ إن لم يُضبط مسار ثانوي
	SecondaryCount int           `json:"secondaryCount"` // عدد النسخ في المسار الثانوي
}

type BackupService struct{ base }

func NewBackupService(m *db.Manager) *BackupService { return &BackupService{base{m}} }

func (s *BackupService) Status() (*BackupStatus, error) {
	files := backup.List(s.m)
	st := &BackupStatus{Dir: backup.Dir(s.m), Files: files}
	if len(files) > 0 {
		st.LastBackupAt = files[0].CreatedAt
	}
	st.SecondaryDir = backup.SecondaryDir(s.m)
	if st.SecondaryDir != "" {
		st.SecondaryCount = len(backup.ListDir(st.SecondaryDir))
	}
	return st, nil
}

// PickSecondaryDir يفتح نافذة اختيار مجلد للنسخ الثانوي. يعيد "" إن ألغى المستخدم.
func (s *BackupService) PickSecondaryDir() (string, error) {
	return pickFolder("اختر مجلداً للنسخ الثانوي (يفضّل أن يكون تخزيناً خارجياً)")
}

// SetSecondaryDir يحفظ مسار النسخ الثانوي. النص الفارغ يلغيه.
func (s *BackupService) SetSecondaryDir(dir string) error {
	return backup.SetSecondaryDir(s.m, dir)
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

// ---------- الوضع الإداري ----------

const adminPasswordLength = 10

// بصمة bcrypt فقط؛ الكلمة السرية غير مخزنة أو مضمّنة في المستند.
const adminPasswordHash = "$2a$12$OaavvpGR1EQegPluRrgai.yU4m2JMMF52WMJWyM6g5HoFoUo.5.IS"

type AdminService struct {
	base
	mu          sync.Mutex
	active      bool
	activatedAt time.Time
	failed      int
	lockedUntil time.Time
	lockMinutes int
}

// adminGuard الوضع الإداري الحالي، تستعمله عمليات الحذف النهائي للتحقق في الخلفية.
var adminGuard *AdminService

func NewAdminService(m *db.Manager) *AdminService {
	s := &AdminService{base: base{m}, lockMinutes: 1}
	adminGuard = s
	// الصندوق يسأل عن الوضع الإداري عند تصحيح المصروفات بعد الإغلاق
	cash.AdminAllowed = func() bool { return adminGuard != nil && adminGuard.Status() }
	return s
}

// requireAdmin يرفض العملية إن لم يكن الوضع الإداري مفعّلاً الآن.
func requireAdmin() error {
	if adminGuard == nil || !adminGuard.Status() {
		return errors.New("هذا الإجراء يتطلب تفعيل الوضع الإداري")
	}
	return nil
}

func (s *AdminService) Status() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.active && time.Since(s.activatedAt) >= 10*time.Minute {
		s.active = false
	}
	return s.active
}

func (s *AdminService) Enter(digits string) (bool, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(digits) != adminPasswordLength {
		return false, nil
	}
	if time.Now().Before(s.lockedUntil) {
		return false, nil
	}
	if bcrypt.CompareHashAndPassword([]byte(adminPasswordHash), []byte(digits)) == nil {
		s.active = true
		s.activatedAt = time.Now()
		s.failed = 0
		s.lockMinutes = 1
		return true, nil
	}
	s.failed++
	if s.failed >= 5 {
		s.lockedUntil = time.Now().Add(time.Duration(s.lockMinutes) * time.Minute)
		s.lockMinutes *= 2
		s.failed = 0
	}
	return false, nil
}

func (s *AdminService) Exit() { s.mu.Lock(); s.active = false; s.mu.Unlock() }
