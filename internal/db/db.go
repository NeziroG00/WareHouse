// Package db يفتح قاعدة SQLite ويُجري الترقيات ويدير النسخ والاستعادة.
package db

import (
	"database/sql"
	_ "embed"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"sync/atomic"

	_ "modernc.org/sqlite" // مشغّل SQLite نقي بلغة Go (بدون CGO)
)

//go:embed schema.sql
var schemaV1 string

//go:embed migration_v2.sql
var schemaV2 string

// migrations[i] ترفع القاعدة إلى الإصدار i+1.
var migrations = []string{schemaV1, schemaV2}

// LatestVersion أحدث إصدار للمخطط يعرفه هذا البرنامج.
var LatestVersion = len(migrations)

// DefaultUserID هو المستخدم الوحيد حالياً (جاهز للتوسعة لاحقاً).
const DefaultUserID int64 = 1

var requiredTables = []string{"users", "settings", "warehouses", "departments", "items", "item_units", "movements"}

// Manager يحتفظ باتصال القاعدة الحالي ويسمح باستبداله عند الاستعادة.
type Manager struct {
	path string
	cur  atomic.Pointer[sql.DB]
}

func NewManager(path string) (*Manager, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, err
	}
	d, err := openAndMigrate(path)
	if err != nil {
		return nil, err
	}
	m := &Manager{path: path}
	m.cur.Store(d)
	return m, nil
}

func (m *Manager) DB() *sql.DB  { return m.cur.Load() }
func (m *Manager) Path() string { return m.path }
func (m *Manager) Dir() string  { return filepath.Dir(m.path) }

func (m *Manager) Close() error {
	if d := m.cur.Load(); d != nil {
		return d.Close()
	}
	return nil
}

func open(path string) (*sql.DB, error) {
	d, err := sql.Open("sqlite", path+"?_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)")
	if err != nil {
		return nil, err
	}
	// مستخدم واحد: اتصال واحد يمنع أي تعارض كتابة. الكود لا يفتح استعلامين متداخلين.
	d.SetMaxOpenConns(1)
	return d, nil
}

func openAndMigrate(path string) (*sql.DB, error) {
	d, err := open(path)
	if err != nil {
		return nil, err
	}
	if err := migrate(d); err != nil {
		d.Close()
		return nil, err
	}
	return d, nil
}

func migrate(d *sql.DB) error {
	var v int
	if err := d.QueryRow("PRAGMA user_version").Scan(&v); err != nil {
		return err
	}
	if v > LatestVersion {
		return fmt.Errorf("قاعدة البيانات أحدث من هذا الإصدار من البرنامج (إصدار المخطط %d)", v)
	}
	for ; v < LatestVersion; v++ {
		tx, err := d.Begin()
		if err != nil {
			return err
		}
		if _, err := tx.Exec(migrations[v]); err != nil {
			tx.Rollback()
			return fmt.Errorf("فشلت ترقية القاعدة إلى الإصدار %d: %w", v+1, err)
		}
		if _, err := tx.Exec(fmt.Sprintf("PRAGMA user_version = %d", v+1)); err != nil {
			tx.Rollback()
			return err
		}
		if err := tx.Commit(); err != nil {
			return err
		}
	}
	// بيانات أولية (آمنة للتكرار)
	if _, err := d.Exec(`INSERT OR IGNORE INTO users(id, name) VALUES (1, 'المستخدم')`); err != nil {
		return err
	}
	_, err := d.Exec(`INSERT OR IGNORE INTO settings(key, value) VALUES
		('date_display', 'gregorian'),
		('default_warn_percent', '20'),
		('currency', 'LYD'),
		('currency_minor_digits', '3'),
		('admin_idle_minutes', '10')`)
	return err
}

// SnapshotTo ينشئ نسخة متسقة من القاعدة الحالية في الملف dest (VACUUM INTO).
func (m *Manager) SnapshotTo(dest string) error {
	if err := os.MkdirAll(filepath.Dir(dest), 0o755); err != nil {
		return err
	}
	tmp := dest + ".tmp"
	_ = os.Remove(tmp)
	if _, err := m.DB().Exec("VACUUM INTO ?", tmp); err != nil {
		_ = os.Remove(tmp)
		return fmt.Errorf("تعذّر إنشاء النسخة الاحتياطية: %w", err)
	}
	return os.Rename(tmp, dest)
}

// CheckFile يتحقق أن الملف قاعدة بيانات صالحة تخص هذا البرنامج.
func CheckFile(path string) error {
	bad := errors.New("الملف المحدد ليس نسخة احتياطية صالحة لهذا البرنامج")
	d, err := open(path)
	if err != nil {
		return bad
	}
	defer d.Close()
	var res string
	if err := d.QueryRow("PRAGMA integrity_check").Scan(&res); err != nil || res != "ok" {
		return bad
	}
	var v int
	if err := d.QueryRow("PRAGMA user_version").Scan(&v); err != nil || v < 1 {
		return bad
	}
	if v > LatestVersion {
		return errors.New("هذه النسخة من إصدار أحدث للبرنامج ولا يمكن استعادتها هنا")
	}
	for _, t := range requiredTables {
		var n int
		if err := d.QueryRow("SELECT count(*) FROM sqlite_master WHERE type='table' AND name=?", t).Scan(&n); err != nil || n != 1 {
			return bad
		}
	}
	return nil
}

// Replace يستبدل القاعدة الحالية بنسخة src بعد التحقق منها.
// تبقى القاعدة الحالية سليمة إذا فشل التحقق.
func (m *Manager) Replace(src string) error {
	tmp := m.path + ".restoring"
	if err := copyFile(src, tmp); err != nil {
		return fmt.Errorf("تعذّرت قراءة ملف النسخة: %w", err)
	}
	if err := CheckFile(tmp); err != nil {
		_ = os.Remove(tmp)
		return err
	}
	if old := m.cur.Load(); old != nil {
		old.Close()
	}
	for _, suffix := range []string{"-wal", "-shm", "-journal"} {
		_ = os.Remove(m.path + suffix)
	}
	if err := os.Rename(tmp, m.path); err != nil {
		_ = os.Remove(tmp)
		if nd, e := openAndMigrate(m.path); e == nil {
			m.cur.Store(nd)
		}
		return err
	}
	nd, err := openAndMigrate(m.path)
	if err != nil {
		return err
	}
	m.cur.Store(nd)
	return nil
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		_ = os.Remove(dst)
		return err
	}
	return out.Close()
}
