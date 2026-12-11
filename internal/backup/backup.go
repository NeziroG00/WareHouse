// Package backup ينشئ النسخ الاحتياطية اليومية ويديرها.
package backup

import (
	"database/sql"
	"errors"
	"io"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"warehouse-app/internal/db"
)

const (
	dailyPrefix = "warehouse-"
	dailySuffix = ".db"
	KeepDaily   = 30
)

func Dir(m *db.Manager) string { return filepath.Join(m.Dir(), "backups") }

func dailyName(t time.Time) string { return dailyPrefix + t.Format("2006-01-02") + dailySuffix }

// SecondarySettingKey مفتاح الإعداد الذي يحفظ مسار النسخ الثانوي (يُفضّل أن يكون تخزيناً خارجياً).
const SecondarySettingKey = "backup_secondary_dir"

// SecondaryDir يعيد مسار النسخ الثانوي المحفوظ، أو "" إن لم يُضبط.
func SecondaryDir(m *db.Manager) string {
	var v string
	err := m.DB().QueryRow(`SELECT value FROM settings WHERE key = ?`, SecondarySettingKey).Scan(&v)
	if errors.Is(err, sql.ErrNoRows) || err != nil {
		return ""
	}
	return strings.TrimSpace(v)
}

// SetSecondaryDir يحفظ مسار النسخ الثانوي بعد التحقق من إمكانية الكتابة فيه. النص الفارغ يلغي المسار.
func SetSecondaryDir(m *db.Manager, dir string) error {
	dir = strings.TrimSpace(dir)
	if dir == "" {
		_, err := m.DB().Exec(`DELETE FROM settings WHERE key = ?`, SecondarySettingKey)
		return err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return errors.New("تعذّر الوصول إلى المجلد المختار: " + err.Error())
	}
	probe := filepath.Join(dir, ".write-test")
	if err := os.WriteFile(probe, []byte("ok"), 0o644); err != nil {
		return errors.New("المجلد المختار لا يسمح بالكتابة فيه")
	}
	_ = os.Remove(probe)
	_, err := m.DB().Exec(`INSERT INTO settings(key, value) VALUES (?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, SecondarySettingKey, dir)
	return err
}

// copySecondary ينسخ نسخة اليوم إلى المسار الثانوي إن كان مضبوطاً، ويحتفظ فيه بآخر KeepDaily نسخة.
func copySecondary(m *db.Manager, name string) error {
	dir := SecondaryDir(m)
	if dir == "" {
		return nil
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	src := filepath.Join(Dir(m), name)
	dst := filepath.Join(dir, name)
	if _, err := os.Stat(dst); err == nil {
		prune(dir)
		return nil
	}
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dst + ".tmp")
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		_ = os.Remove(dst + ".tmp")
		return err
	}
	if err := out.Close(); err != nil {
		_ = os.Remove(dst + ".tmp")
		return err
	}
	if err := os.Rename(dst+".tmp", dst); err != nil {
		return err
	}
	prune(dir)
	return nil
}

// EnsureDaily ينشئ نسخة اليوم إن لم توجد، ثم يحذف الأقدم من آخر KeepDaily نسخة.
func EnsureDaily(m *db.Manager) error {
	dir := Dir(m)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	dest := filepath.Join(dir, dailyName(time.Now()))
	if _, err := os.Stat(dest); err != nil {
		if err := m.SnapshotTo(dest); err != nil {
			return err
		}
	}
	prune(dir)
	// فشل النسخ الثانوي لا يوقف النسخة الأساسية، ويُعاد الخطأ لتظهر حالته في الإعدادات.
	return copySecondary(m, filepath.Base(dest))
}

func prune(dir string) {
	files, _ := filepath.Glob(filepath.Join(dir, dailyPrefix+"????-??-??"+dailySuffix))
	sort.Strings(files) // الأسماء تحمل التاريخ فالترتيب زمني
	for len(files) > KeepDaily {
		_ = os.Remove(files[0])
		files = files[1:]
	}
}

type File struct {
	Name      string `json:"name"`
	Size      int64  `json:"size"`
	CreatedAt string `json:"createdAt"` // ISO UTC
}

// List يعيد ملفات النسخ الموجودة في مجلد النسخ (الأحدث أولاً).
func List(m *db.Manager) []File { return ListDir(Dir(m)) }

// ListDir يعيد ملفات النسخ الموجودة في مجلد محدد (الأحدث أولاً).
func ListDir(dir string) []File {
	entries, _ := os.ReadDir(dir)
	out := []File{}
	for _, e := range entries {
		if e.IsDir() || filepath.Ext(e.Name()) != ".db" {
			continue
		}
		info, err := e.Info()
		if err != nil {
			continue
		}
		out = append(out, File{Name: e.Name(), Size: info.Size(), CreatedAt: info.ModTime().UTC().Format("2006-01-02T15:04:05Z")})
	}
	sort.Slice(out, func(i, j int) bool { return out[i].CreatedAt > out[j].CreatedAt })
	return out
}

// SafetyCopy نسخة أمان من القاعدة الحالية قبل أي استعادة.
func SafetyCopy(m *db.Manager) (string, error) {
	dir := Dir(m)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", err
	}
	dest := filepath.Join(dir, "pre-restore-"+time.Now().Format("2006-01-02_150405")+dailySuffix)
	return dest, m.SnapshotTo(dest)
}
