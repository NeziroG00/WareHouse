// Package backup ينشئ النسخ الاحتياطية اليومية ويديرها.
package backup

import (
	"os"
	"path/filepath"
	"sort"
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
	return nil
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
func List(m *db.Manager) []File {
	entries, _ := os.ReadDir(Dir(m))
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
