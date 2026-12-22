package services

import (
	"database/sql"
	"errors"
	"fmt"
	"path/filepath"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"

	"warehouse-app/internal/backup"
	"warehouse-app/internal/db"
)

// lockAtKey يحفظ لحظة بدء القفل (RFC3339). يغيب المفتاح إن لم يكن القفل مفعّلاً.
const lockAtKey = "lock_at"

// القفل يبدأ عند 9:30 صباحاً من اليوم الذي يكمل فيه العدد المختار من الأيام.
const (
	lockHour   = 9
	lockMinute = 30
)

// lockMaxDays أكبر عدد أيام يقبله القفل. 0 يعني إلغاء القفل.
const lockMaxDays = 3650

// lockPasswordHash بصمة كلمة الوضع الإداري التي يُتحقق منها عند الفتح. متغير ليتمكن الاختبار من استبدالها.
var lockPasswordHash = adminPasswordHash

// LockService قفل البرنامج المؤجّل، ويُفعَّل ويُدار من الإعدادات السرية داخل الوضع الإداري.
type LockService struct{ base }

func NewLockService(m *db.Manager) *LockService { return &LockService{base{m}} }

// Activate يفعّل القفل بعد عدد من الأيام، أو يلغيه إن كان days = 0.
// يتطلب الوضع الإداري مفعّلاً، ويعيد لحظة القفل (فارغة عند الإلغاء).
func (s *LockService) Activate(days int, now time.Time) (string, error) {
	if err := requireAdmin(); err != nil {
		return "", err
	}
	if days < 0 || days > lockMaxDays {
		return "", errors.New("عدد الأيام غير مدعوم")
	}
	if days == 0 {
		_, err := s.m.DB().Exec(`DELETE FROM settings WHERE key = ?`, lockAtKey)
		return "", err
	}
	target := now.AddDate(0, 0, days)
	at := time.Date(target.Year(), target.Month(), target.Day(), lockHour, lockMinute, 0, 0, now.Location())
	return s.schedule(at)
}

// ActivateTrial يجدول القفل بعد عدد من الساعات للتجربة فقط (من 1 إلى 168)، ويتطلب الوضع الإداري.
func (s *LockService) ActivateTrial(hours int, now time.Time) (string, error) {
	if err := requireAdmin(); err != nil {
		return "", err
	}
	if hours < 1 || hours > 168 {
		return "", errors.New("عدد الساعات يجب أن يكون بين 1 و168")
	}
	return s.schedule(now.Add(time.Duration(hours) * time.Hour))
}

// schedule يحفظ لحظة القفل ويضع الوشم على النسخ الاحتياطية.
func (s *LockService) schedule(at time.Time) (string, error) {
	_, err := s.m.DB().Exec(`INSERT INTO settings(key, value) VALUES (?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, lockAtKey, at.Format(time.RFC3339))
	if err != nil {
		return "", err
	}
	// القفل مفعّل الآن حتى لو فشل وشم بعض النسخ، لذلك يُعاد الخطأ مع العدد المنجز
	stamped, serr := s.stampBackups(at.Format(time.RFC3339))
	if serr != nil {
		return at.Format(time.RFC3339), fmt.Errorf("تم تفعيل القفل ووُسمت %d نسخة، لكن تعذّر وشم بعضها: %v", stamped, serr)
	}
	return at.Format(time.RFC3339), nil
}

// stampBackups يضع وشم القفل (مفتاح lock_stamp) على كل نسخة في المسارين الرئيسي والثانوي.
// يعيد عدد النسخ الموسومة بنجاح، وأول خطأ إن وُجد.
func (s *LockService) stampBackups(lockAt string) (int, error) {
	dirs := []string{backup.Dir(s.m)}
	if sec := backup.SecondaryDir(s.m); sec != "" {
		dirs = append(dirs, sec)
	}
	stamped := 0
	var firstErr error
	for _, dir := range dirs {
		files, _ := filepath.Glob(filepath.Join(dir, "warehouse-*.db"))
		for _, f := range files {
			if err := stampFile(f, lockAt); err != nil {
				if firstErr == nil {
					firstErr = err
				}
				continue
			}
			stamped++
		}
	}
	return stamped, firstErr
}

// stampFile يكتب وشم القفل في ملف نسخة واحدة دون المساس ببياناتها.
func stampFile(path, lockAt string) error {
	d, err := sql.Open("sqlite", path+"?_pragma=busy_timeout(5000)")
	if err != nil {
		return err
	}
	defer d.Close()
	_, err = d.Exec(`INSERT INTO settings(key, value) VALUES ('lock_stamp', ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, lockAt)
	return err
}

// Status يعيد هل القفل مفعّل الآن، ولحظة بدئه إن كان مفعّلاً (حتى لو لم يبدأ بعد).
func (s *LockService) Status(now time.Time) (locked bool, lockAt string, err error) {
	var v string
	err = s.m.DB().QueryRow(`SELECT value FROM settings WHERE key = ?`, lockAtKey).Scan(&v)
	if errors.Is(err, sql.ErrNoRows) {
		return false, "", nil
	}
	if err != nil {
		return false, "", err
	}
	at, perr := time.Parse(time.RFC3339, v)
	if perr != nil {
		return false, "", perr
	}
	return !now.Before(at), at.Format(time.RFC3339), nil
}

// Unlock يفتح القفل إن كانت الكلمة صحيحة بالصيغة: yy/mm/dd:-نعم + كلمة الوضع الإداري معكوسة.
// التاريخ هو تاريخ اليوم وقت الإدخال. عند النجاح يُلغى القفل.
func (s *LockService) Unlock(input string, now time.Time) (bool, error) {
	prefix := now.Format("06/01/02") + ":-نعم"
	if !strings.HasPrefix(input, prefix) {
		return false, nil
	}
	digits := []rune(strings.TrimPrefix(input, prefix))
	if len(digits) != adminPasswordLength {
		return false, nil
	}
	for i, j := 0, len(digits)-1; i < j; i, j = i+1, j-1 {
		digits[i], digits[j] = digits[j], digits[i]
	}
	if bcrypt.CompareHashAndPassword([]byte(lockPasswordHash), []byte(string(digits))) != nil {
		return false, nil
	}
	if _, err := s.m.DB().Exec(`DELETE FROM settings WHERE key = ?`, lockAtKey); err != nil {
		return false, err
	}
	return true, nil
}
