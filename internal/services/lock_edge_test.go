package services

import (
	"testing"
	"time"
)

// حدود الأيام والساعات وحالات الحالة والفتح التي لا تغطيها الاختبارات الأساسية.

func TestLockDayBoundaries(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	svc := NewLockService(m)
	for _, d := range []int{1, 3650} {
		if _, err := svc.Activate(d, fixedNow()); err != nil {
			t.Fatalf("عدد الأيام %d يجب أن يُقبل: %v", d, err)
		}
	}
	for _, d := range []int{-1, 3651} {
		if _, err := svc.Activate(d, fixedNow()); err == nil {
			t.Fatalf("عدد الأيام %d يجب أن يُرفض", d)
		}
	}
}

func TestLockZeroDaysReturnsEmptyAndNoError(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	at, err := NewLockService(m).Activate(0, fixedNow())
	if err != nil || at != "" {
		t.Fatalf("الإلغاء بلا قفل سابق: at=%q err=%v", at, err)
	}
}

func TestLockStatusWithoutAnyLock(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	locked, at, err := NewLockService(m).Status(fixedNow())
	if err != nil || locked || at != "" {
		t.Fatalf("بلا قفل: locked=%v at=%q err=%v", locked, at, err)
	}
}

func TestLockStatusExactlyAtScheduledMinuteIsLocked(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	svc := NewLockService(m)
	at, err := svc.Activate(1, fixedNow())
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := time.Parse(time.RFC3339, at)
	if err != nil {
		t.Fatal(err)
	}
	locked, _, err := svc.Status(parsed)
	if err != nil || !locked {
		t.Fatalf("عند اللحظة المحددة بالضبط يجب أن يكون القفل فعالاً: locked=%v err=%v", locked, err)
	}
	locked, _, _ = svc.Status(parsed.Add(-time.Second))
	if locked {
		t.Fatal("قبل ثانية من اللحظة لا يجب أن يكون القفل فعالاً")
	}
}

func TestUnlockWithoutAnyLockStillValidatesPhrase(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	useTestPasswordHash(t)
	ok, err := NewLockService(m).Unlock("26/12/21:-نعم0987654321", fixedNow())
	if err != nil || !ok {
		t.Fatalf("الفتح بالكلمة الصحيحة لا يحتاج قفلاً سابقاً: ok=%v err=%v", ok, err)
	}
}

func TestUnlockRejectsExtraCharactersAfterPassword(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	useTestPasswordHash(t)
	ok, err := NewLockService(m).Unlock("26/12/21:-نعم09876543210", fixedNow())
	if err != nil || ok {
		t.Fatalf("أرقام زائدة بعد الكلمة يجب أن تُرفض: ok=%v err=%v", ok, err)
	}
}

func TestUnlockRejectsLettersInsidePassword(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	useTestPasswordHash(t)
	ok, err := NewLockService(m).Unlock("26/12/21:-نعمA987654321", fixedNow())
	if err != nil || ok {
		t.Fatalf("حروف داخل الكلمة يجب أن تُرفض: ok=%v err=%v", ok, err)
	}
}

func TestUnlockDateUsesLocalDayOfEntry(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	useTestPasswordHash(t)
	svc := NewLockService(m)
	// آخر لحظة في اليوم: التاريخ يبقى 21 وليس 22
	lateNight := time.Date(2026, 12, 21, 23, 59, 59, 0, time.Local)
	ok, _ := svc.Unlock("26/12/21:-نعم0987654321", lateNight)
	if !ok {
		t.Fatal("آخر لحظة في اليوم تبقى تاريخ اليوم نفسه")
	}
}

func TestTrialHourBoundaries(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	svc := NewLockService(m)
	for _, h := range []int{1, 168} {
		if _, err := svc.ActivateTrial(h, fixedNow()); err != nil {
			t.Fatalf("الساعات %d يجب أن تُقبل: %v", h, err)
		}
	}
	for _, h := range []int{-5, 169} {
		if _, err := svc.ActivateTrial(h, fixedNow()); err == nil {
			t.Fatalf("الساعات %d يجب أن تُرفض", h)
		}
	}
}

func TestTrialReplacesPreviousSchedule(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	svc := NewLockService(m)
	if _, err := svc.Activate(24, fixedNow()); err != nil {
		t.Fatal(err)
	}
	at, err := svc.ActivateTrial(3, fixedNow())
	if err != nil {
		t.Fatal(err)
	}
	want := fixedNow().Add(3 * time.Hour).Format(time.RFC3339)
	if at != want {
		t.Fatalf("التجربة يجب أن تستبدل الجدولة السابقة: %s والمتوقع %s", at, want)
	}
}
