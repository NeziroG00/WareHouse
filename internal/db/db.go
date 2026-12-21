// Package db يفتح قاعدة SQLite ويُجري الترقيات ويدير النسخ والاستعادة.
package db

import (
	"crypto/rand"
	"database/sql"
	_ "embed"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"

	_ "modernc.org/sqlite" // مشغّل SQLite نقي بلغة Go (بدون CGO)
)

//go:embed schema.sql
var schemaV1 string

//go:embed migration_v2.sql
var schemaV2 string

//go:embed migration_v3_cash.sql
var schemaV3 string

//go:embed migration_v4_display.sql
var schemaV4 string

//go:embed migration_v5_cash_customer_balance.sql
var schemaV5 string

//go:embed migration_v6_cash_customer_balances.sql
var schemaV6 string

//go:embed migration_v7_cash_payouts.sql
var schemaV7 string

//go:embed migration_v8_balance_direction.sql
var schemaV8 string

//go:embed migration_v9_session_debts.sql
var schemaV9 string

//go:embed migration_v10_sections.sql
var schemaV10 string

//go:embed migration_v12_customer_renames.sql
var schemaV12 string

// migrations[i] ترفع القاعدة إلى الإصدار i+1.
// migrations[10] (الإصدار 11) لا يُنفَّذ كنص SQL: منطقه في migrateV11 لأنه يحتاج فحص الأعمدة قبل الإضافة.
var migrations = []string{schemaV1, schemaV2, schemaV3, schemaV4, schemaV5, schemaV6, schemaV7, schemaV8, schemaV9, schemaV10, "", schemaV12, ""}

// LatestVersion أحدث إصدار للمخطط يعرفه هذا البرنامج.
var LatestVersion = len(migrations)

// DefaultUserID هو المستخدم الوحيد حالياً (جاهز للتوسعة لاحقاً).
const DefaultUserID int64 = 1

// جداول الصندوق (cash_*) غير مذكورة هنا عمداً: النسخ القديمة قبل v3 يجب أن تبقى قابلة للاستعادة
// (تُرقّى تلقائياً عند الفتح).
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
		var migrationErr error
		if v == 1 {
			migrationErr = migrateV2(tx)
		} else if v == 6 {
			migrationErr = migrateV7(tx)
		} else if v == 7 {
			migrationErr = migrateV8(tx)
		} else if v == 9 {
			migrationErr = migrateV10(tx)
		} else if v == 10 {
			migrationErr = migrateV11(tx)
		} else if v == 12 {
			migrationErr = migrateV13(tx)
		} else {
			_, migrationErr = tx.Exec(migrations[v])
		}
		if migrationErr != nil {
			tx.Rollback()
			return fmt.Errorf("فشلت ترقية القاعدة إلى الإصدار %d: %w", v+1, migrationErr)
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
		('admin_idle_minutes', '10'),
		('cash_currency_label', 'د.ل'),
		('cash_sheet_includes_expenses', '0'),
		('stock_time_format', '24'),
		('cash_date_display', 'gregorian'),
		('cash_time_format', '24'),
		('cash_minor_digits', '3')`)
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

func tableHasColumn(tx *sql.Tx, table, column string) (bool, error) {
	rows, err := tx.Query("PRAGMA table_info(" + table + ")")
	if err != nil {
		return false, err
	}
	defer rows.Close()
	for rows.Next() {
		var cid, notNull, pk int
		var name, typ string
		var defaultValue any
		if err := rows.Scan(&cid, &name, &typ, &notNull, &defaultValue, &pk); err != nil {
			return false, err
		}
		if name == column {
			return true, nil
		}
	}
	return false, rows.Err()
}

func migration_v2_suffix(schema, marker string) string {
	index := strings.Index(schema, marker)
	if index < 0 {
		return ""
	}
	return schema[index:]
}

func migrateV2(tx *sql.Tx) error {
	itemColumns := map[string]string{
		"avg_cost_minor":        "ALTER TABLE items ADD COLUMN avg_cost_minor INTEGER NOT NULL DEFAULT 0",
		"retail_price_minor":    "ALTER TABLE items ADD COLUMN retail_price_minor INTEGER NOT NULL DEFAULT 0",
		"wholesale_price_minor": "ALTER TABLE items ADD COLUMN wholesale_price_minor INTEGER NOT NULL DEFAULT 0",
		"wholesale_qty":         "ALTER TABLE items ADD COLUMN wholesale_qty INTEGER NOT NULL DEFAULT 0",
	}
	for column, statement := range itemColumns {
		exists, err := tableHasColumn(tx, "items", column)
		if err != nil {
			return err
		}
		if !exists {
			if _, err := tx.Exec(statement); err != nil {
				return err
			}
		}
	}

	complete, err := tableHasColumn(tx, "movements", "purchase_mode")
	if err != nil {
		return err
	}
	if !complete {
		const movementMigrationMarker = "ALTER TABLE movements RENAME TO movements_v1;"
		movementMigration := migration_v2_suffix(schemaV2, movementMigrationMarker)
		if movementMigration == "" {
			movementMigration = schemaV2
		}
		if _, err := tx.Exec(movementMigration); err != nil {
			return err
		}
	}

	_, err = tx.Exec(`CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY,
  invoice_no TEXT NOT NULL DEFAULT '',
  supplier_name TEXT NOT NULL DEFAULT '',
  invoice_date TEXT,
  invoice_discount_minor INTEGER NOT NULL DEFAULT 0,
  invoice_discount_percent_milli INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(invoice_date);
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  movement_id INTEGER,
  operation TEXT NOT NULL CHECK (operation IN ('delete','update','correction')),
  before_json TEXT NOT NULL,
  after_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_movement ON audit_log(movement_id);
CREATE INDEX IF NOT EXISTS idx_audit_date ON audit_log(created_at);`)
	return err
}

func migrateV7(tx *sql.Tx) error {
	columns := map[string]string{
		"kind":                "ALTER TABLE cash_customer_balance_entries ADD COLUMN kind TEXT NOT NULL DEFAULT ''",
		"session_id":          "ALTER TABLE cash_customer_balance_entries ADD COLUMN session_id INTEGER REFERENCES cash_sessions(id)",
		"drawer_effect_minor": "ALTER TABLE cash_customer_balance_entries ADD COLUMN drawer_effect_minor INTEGER NOT NULL DEFAULT 0",
		"corrects_entry_id":   "ALTER TABLE cash_customer_balance_entries ADD COLUMN corrects_entry_id INTEGER REFERENCES cash_customer_balance_entries(id)",
	}
	for column, statement := range columns {
		exists, err := tableHasColumn(tx, "cash_customer_balance_entries", column)
		if err != nil {
			return err
		}
		if !exists {
			if _, err := tx.Exec(statement); err != nil {
				return err
			}
		}
	}
	if _, err := tx.Exec(`CREATE INDEX IF NOT EXISTS idx_cash_balance_entries_session ON cash_customer_balance_entries(session_id);
CREATE INDEX IF NOT EXISTS idx_cash_balance_entries_corrects ON cash_customer_balance_entries(corrects_entry_id);`); err != nil {
		return err
	}
	exists, err := tableHasColumn(tx, "cash_closings", "payouts_minor")
	if err != nil {
		return err
	}
	if !exists {
		if _, err := tx.Exec(`ALTER TABLE cash_closings ADD COLUMN payouts_minor INTEGER NOT NULL DEFAULT 0`); err != nil {
			return err
		}
	}
	return nil
}

// migrateV8 يضيف عمود الاتجاه إن لم يكن موجوداً (آمن عند إعادة التشغيل)، ثم يطبّق فهرس الهوية الجديد.
func migrateV8(tx *sql.Tx) error {
	var n int
	if err := tx.QueryRow(`SELECT COUNT(*) FROM pragma_table_info('cash_customer_balances') WHERE name = 'direction'`).Scan(&n); err != nil {
		return err
	}
	if n == 0 {
		if _, err := tx.Exec(`ALTER TABLE cash_customer_balances ADD COLUMN direction TEXT NOT NULL DEFAULT 'owed_to_customer'
			CHECK (direction IN ('customer_owes', 'owed_to_customer'))`); err != nil {
			return err
		}
	}
	_, err := tx.Exec(migrations[7])
	return err
}

// migrateV10 يضيف عمود الترجيع للأصناف إن لم يكن موجوداً (آمن عند إعادة التشغيل)، ثم يطبّق جداول الأقسام.
func migrateV10(tx *sql.Tx) error {
	var n int
	if err := tx.QueryRow(`SELECT COUNT(*) FROM pragma_table_info('items') WHERE name = 'returnable'`).Scan(&n); err != nil {
		return err
	}
	if n == 0 {
		if _, err := tx.Exec(`ALTER TABLE items ADD COLUMN returnable INTEGER NOT NULL DEFAULT 1 CHECK (returnable IN (0,1))`); err != nil {
			return err
		}
	}
	_, err := tx.Exec(migrations[9])
	return err
}

// migrateV11 يضيف عمود sub_type إلى الحركات (نوع فرعي مثل «ترجيع»)، ويصنّف الترجيعات القديمة.
// الترجيع من القسم يُسجَّل بنوع in وملاحظة تبدأ بـ«ترجيع من القسم:»، فيُعلَّم هنا بالنوع return دون تغيير type أو الرصيد.
// آمن عند إعادة التشغيل: لا يضيف العمود إن كان موجوداً.
func migrateV11(tx *sql.Tx) error {
	var n int
	if err := tx.QueryRow(`SELECT COUNT(*) FROM pragma_table_info('movements') WHERE name = 'sub_type'`).Scan(&n); err != nil {
		return err
	}
	if n == 0 {
		if _, err := tx.Exec(`ALTER TABLE movements ADD COLUMN sub_type TEXT NOT NULL DEFAULT ''`); err != nil {
			return err
		}
	}
	_, err := tx.Exec(`UPDATE movements SET sub_type = 'return' WHERE type = 'in' AND note LIKE 'ترجيع من القسم:%' AND sub_type = ''`)
	return err
}

// migrateV13 يضيف رمز تعريف عشوائياً لكل قاعدة بيانات (صف في settings لا يمس أي بيانات).
// يُستعمل لتمييز القاعدة وقاعدة نسخها الاحتياطية، ولا يُعاد توليده إن كان موجوداً.
func migrateV13(tx *sql.Tx) error {
	var n int
	if err := tx.QueryRow(`SELECT COUNT(*) FROM settings WHERE key = 'app_marker'`).Scan(&n); err != nil {
		return err
	}
	if n > 0 {
		return nil
	}
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return err
	}
	_, err := tx.Exec(`INSERT INTO settings(key, value) VALUES ('app_marker', ?)`, hex.EncodeToString(buf))
	return err
}
