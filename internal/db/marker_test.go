package db

import (
	"path/filepath"
	"regexp"
	"testing"
)

// رمز التعريف: صف app_marker يُولَّد مرة واحدة لكل قاعدة، ويبقى ثابتاً عند إعادة الفتح.

var markerRe = regexp.MustCompile(`^[0-9a-f]{32}$`)

func readMarker(t *testing.T, m *Manager) string {
	t.Helper()
	var v string
	if err := m.DB().QueryRow(`SELECT value FROM settings WHERE key = 'app_marker'`).Scan(&v); err != nil {
		t.Fatalf("رمز التعريف غير موجود: %v", err)
	}
	return v
}

func TestMarkerIsGeneratedAsHexAndStable(t *testing.T) {
	path := filepath.Join(t.TempDir(), "marker.db")
	m, err := NewManager(path)
	if err != nil {
		t.Fatal(err)
	}
	first := readMarker(t, m)
	if !markerRe.MatchString(first) {
		t.Fatalf("الرمز يجب أن يكون 32 حرف سداسي عشري: %q", first)
	}
	m.Close()

	m2, err := NewManager(path)
	if err != nil {
		t.Fatal(err)
	}
	defer m2.Close()
	if again := readMarker(t, m2); again != first {
		t.Fatalf("الرمز تغيّر عند إعادة الفتح: %s ثم %s", first, again)
	}
}

func TestMarkerIsUniquePerDatabase(t *testing.T) {
	a, err := NewManager(filepath.Join(t.TempDir(), "a.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer a.Close()
	b, err := NewManager(filepath.Join(t.TempDir(), "b.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	if readMarker(t, a) == readMarker(t, b) {
		t.Fatal("كل قاعدة يجب أن تحمل رمزاً مختلفاً")
	}
}

func TestMigrateV13DoesNotOverwriteExistingMarker(t *testing.T) {
	m, err := NewManager(filepath.Join(t.TempDir(), "keep.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer m.Close()
	before := readMarker(t, m)
	if _, err := m.DB().Exec(`PRAGMA user_version = 12`); err != nil {
		t.Fatal(err)
	}
	if err := migrate(m.DB()); err != nil {
		t.Fatal(err)
	}
	if after := readMarker(t, m); after != before {
		t.Fatal("الترحيل لا يجب أن يستبدل رمزاً موجوداً")
	}
}
