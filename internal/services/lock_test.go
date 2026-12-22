package services

import (
	"database/sql"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"golang.org/x/crypto/bcrypt"
)

// كلمة اختبار معروفة: 1234567890، وعكسها 0987654321.
func useTestPasswordHash(t *testing.T) {
	t.Helper()
	h, err := bcrypt.GenerateFromPassword([]byte("1234567890"), bcrypt.MinCost)
	if err != nil {
		t.Fatal(err)
	}
	old := lockPasswordHash
	lockPasswordHash = string(h)
	t.Cleanup(func() { lockPasswordHash = old })
}

// اليوم الثابت للاختبارات: 21 ديسمبر 2026 الساعة 10 صباحاً بالتوقيت المحلي.
func fixedNow() time.Time {
	return time.Date(2026, 12, 21, 10, 0, 0, 0, time.Local)
}

func TestLockActivateRequiresAdminMode(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	adminGuard.mu.Lock()
	adminGuard.active = false
	adminGuard.mu.Unlock()
	if _, err := NewLockService(m).Activate(24, fixedNow()); err == nil {
		t.Fatal("التفعيل بدون الوضع الإداري يجب أن يُرفض")
	}
}

func TestLockActivateRejectsOutOfRangeDays(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	svc := NewLockService(m)
	for _, d := range []int{-1, 3651} {
		if _, err := svc.Activate(d, fixedNow()); err == nil {
			t.Fatalf("عدد الأيام %d يجب أن يُرفض", d)
		}
	}
}

func TestLockActivateSchedulesAt0930AfterDays(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	at, err := NewLockService(m).Activate(24, fixedNow())
	if err != nil {
		t.Fatal(err)
	}
	want := time.Date(2027, 1, 14, 9, 30, 0, 0, time.Local).Format(time.RFC3339)
	if at != want {
		t.Fatalf("لحظة القفل = %s والمتوقع %s", at, want)
	}
}

func TestLockStatusFlipsAtScheduledTime(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	svc := NewLockService(m)
	if _, err := svc.Activate(1, fixedNow()); err != nil {
		t.Fatal(err)
	}
	locked, _, err := svc.Status(fixedNow())
	if err != nil || locked {
		t.Fatalf("قبل الموعد لا يجب أن يكون القفل فعالاً: locked=%v err=%v", locked, err)
	}
	after := time.Date(2026, 12, 22, 9, 31, 0, 0, time.Local)
	locked, lockAt, err := svc.Status(after)
	if err != nil || !locked || lockAt == "" {
		t.Fatalf("بعد الموعد يجب أن يكون القفل فعالاً: locked=%v lockAt=%q err=%v", locked, lockAt, err)
	}
}

func TestLockCancelRemovesLock(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	svc := NewLockService(m)
	if _, err := svc.Activate(24, fixedNow()); err != nil {
		t.Fatal(err)
	}
	at, err := svc.Activate(0, fixedNow())
	if err != nil || at != "" {
		t.Fatalf("الإلغاء يجب أن يعيد نصاً فارغاً بلا خطأ: at=%q err=%v", at, err)
	}
	_, lockAt, _ := svc.Status(fixedNow().AddDate(1, 0, 0))
	if lockAt != "" {
		t.Fatal("بعد الإلغاء لا يجب أن يبقى موعد قفل")
	}
}

func TestUnlockAcceptsCorrectPhrase(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	useTestPasswordHash(t)
	svc := NewLockService(m)
	if _, err := svc.Activate(1, fixedNow()); err != nil {
		t.Fatal(err)
	}
	ok, err := svc.Unlock("26/12/21:-نعم0987654321", fixedNow())
	if err != nil || !ok {
		t.Fatalf("الكلمة الصحيحة يجب أن تفتح القفل: ok=%v err=%v", ok, err)
	}
	if _, lockAt, _ := svc.Status(fixedNow().AddDate(0, 0, 5)); lockAt != "" {
		t.Fatal("بعد الفتح يُلغى القفل")
	}
}

func TestUnlockRejectsWrongForms(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	useTestPasswordHash(t)
	svc := NewLockService(m)
	bad := []struct{ name, in string }{
		{name: "تاريخ خاطئ", in: "26/12/20:-نعم0987654321"},
		{name: "بلا كلمة نعم", in: "26/12/21:-0987654321"},
		{name: "بلا عكس", in: "26/12/21:-نعم1234567890"},
		{name: "كلمة قصيرة", in: "26/12/21:-نعم098765"},
		{name: "كلمة خاطئة", in: "26/12/21:-نعم1111111111"},
		{name: "فارغ", in: ""},
		{name: "بلا النقطتين", in: "26/12/21نعم0987654321"},
	}
	for _, c := range bad {
		ok, err := svc.Unlock(c.in, fixedNow())
		if err != nil || ok {
			t.Errorf("%s: يجب أن يُرفض، ok=%v err=%v", c.name, ok, err)
		}
	}
}

func TestUnlockOnlyWorksOnItsOwnDay(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	useTestPasswordHash(t)
	svc := NewLockService(m)
	if _, err := svc.Activate(1, fixedNow()); err != nil {
		t.Fatal(err)
	}
	// الكلمة صحيحة لتاريخ 21 ديسمبر فقط، فإن أُدخلت في 22 تُرفض
	tomorrow := fixedNow().AddDate(0, 0, 1)
	ok, _ := svc.Unlock("26/12/21:-نعم0987654321", tomorrow)
	if ok {
		t.Fatal("كلمة اليوم السابق لا يجب أن تفتح القفل في يوم آخر")
	}
}

func TestActivateStampsBackupFiles(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	backupDir := filepath.Join(m.Dir(), "backups")
	if err := os.MkdirAll(backupDir, 0o755); err != nil {
		t.Fatal(err)
	}
	nb, err := sql.Open("sqlite", filepath.Join(backupDir, "warehouse-2026-12-20.db")+"?_pragma=foreign_keys(1)")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := nb.Exec(`CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)`); err != nil {
		t.Fatal(err)
	}
	nb.Close()

	at, err := NewLockService(m).Activate(24, fixedNow())
	if err != nil {
		t.Fatal(err)
	}
	db2, err := sql.Open("sqlite", filepath.Join(backupDir, "warehouse-2026-12-20.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer db2.Close()
	var stamp string
	if err := db2.QueryRow(`SELECT value FROM settings WHERE key='lock_stamp'`).Scan(&stamp); err != nil {
		t.Fatalf("الوشم غير موجود في النسخة: %v", err)
	}
	if stamp != at {
		t.Fatalf("الوشم = %s والمتوقع %s", stamp, at)
	}
}

func TestActivateKeepsLockWhenABackupCannotBeStamped(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	backupDir := filepath.Join(m.Dir(), "backups")
	if err := os.MkdirAll(backupDir, 0o755); err != nil {
		t.Fatal(err)
	}
	// ملف تالف ليس قاعدة بيانات: يجب أن يُبلَّغ عنه، ويبقى القفل مفعّلاً
	if err := os.WriteFile(filepath.Join(backupDir, "warehouse-broken.db"), []byte("not a database at all"), 0o644); err != nil {
		t.Fatal(err)
	}
	svc := NewLockService(m)
	at, err := svc.Activate(24, fixedNow())
	if err == nil || !strings.Contains(err.Error(), "تعذّر وشم") {
		t.Fatalf("يجب الإبلاغ عن فشل الوشم: %v", err)
	}
	if at == "" {
		t.Fatal("القفل يجب أن يبقى مجدولاً رغم فشل وشم نسخة")
	}
	_, lockAt, _ := svc.Status(fixedNow())
	if lockAt == "" {
		t.Fatal("القفل لم يُحفظ")
	}
}

func TestActivateTrialRequiresAdminAndSchedulesHours(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	svc := NewLockService(m)
	adminGuard.mu.Lock()
	adminGuard.active = false
	adminGuard.mu.Unlock()
	if _, err := svc.ActivateTrial(5, fixedNow()); err == nil {
		t.Fatal("التجربة بدون الوضع الإداري يجب أن تُرفض")
	}
	adminGuard.mu.Lock()
	adminGuard.active = true
	adminGuard.mu.Unlock()
	at, err := svc.ActivateTrial(2, fixedNow())
	if err != nil {
		t.Fatal(err)
	}
	want := fixedNow().Add(2 * time.Hour).Format(time.RFC3339)
	if at != want {
		t.Fatalf("لحظة التجربة = %s والمتوقع %s", at, want)
	}
	for _, h := range []int{0, 169} {
		if _, err := svc.ActivateTrial(h, fixedNow()); err == nil {
			t.Fatalf("عدد الساعات %d يجب أن يُرفض", h)
		}
	}
}
