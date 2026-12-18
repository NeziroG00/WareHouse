package db

import (
	"path/filepath"
	"testing"
)

// الترحيل v10 يُنشئ جداول الأقسام، ويضيف إعداد الترجيع للأصناف ووقت الترحيل الافتراضي 23:30.
func TestV10AddsSectionTablesWithDefaults(t *testing.T) {
	m, err := NewManager(filepath.Join(t.TempDir(), "sections.db"))
	if err != nil {
		t.Fatal(err)
	}
	d := m.DB()
	var version int
	if err := d.QueryRow("PRAGMA user_version").Scan(&version); err != nil {
		t.Fatal(err)
	}
	if version != LatestVersion {
		t.Fatalf("الإصدار يجب أن يكون %d والفعلي %d", LatestVersion, version)
	}
	for _, tbl := range []string{"section_settings", "section_stock", "section_postings"} {
		var n int
		if err := d.QueryRow(`SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name=?`, tbl).Scan(&n); err != nil || n != 1 {
			t.Fatalf("الجدول %s غير موجود: %v", tbl, err)
		}
	}
	var post string
	if err := d.QueryRow(`SELECT value FROM settings WHERE key='section_post_time'`).Scan(&post); err != nil || post != "23:30" {
		t.Fatalf("وقت الترحيل الافتراضي يجب أن يكون 23:30 والفعلي %q: %v", post, err)
	}
	if _, err := d.Exec(`INSERT INTO warehouses(id,name) VALUES(1,'مخزن')`); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO items(id,warehouse_id,name,base_unit,balance) VALUES(1,1,'دجاج','ربع',0)`); err != nil {
		t.Fatal(err)
	}
	var ret int
	if err := d.QueryRow(`SELECT returnable FROM items WHERE id=1`).Scan(&ret); err != nil || ret != 1 {
		t.Fatalf("الصنف القديم والجديد يجب أن يكون قابلاً للترجيع افتراضياً: %d %v", ret, err)
	}
}
