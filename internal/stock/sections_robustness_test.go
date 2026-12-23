package stock

import (
	"database/sql"
	"fmt"
	"math/rand"
	"testing"
	"time"
)

// اختبارات متانة الأقسام: الترجيع والترحيل (يدوي وتلقائي) بأوضاعها.
// الثابت الأساسي: رصيد القسم + المرحَّل = صافي حركات القسم، والرصيد لا يكون سالباً.

func trySectionPostAll(d *sql.DB, now time.Time) error {
	tx, err := d.Begin()
	if err != nil {
		return err
	}
	if _, err := PostAll(tx, now); err != nil {
		tx.Rollback()
		return err
	}
	return tx.Commit()
}

func trySectionAutoPost(d *sql.DB, now time.Time, postTime string) error {
	tx, err := d.Begin()
	if err != nil {
		return err
	}
	if _, err := AutoPost(tx, now, postTime); err != nil {
		tx.Rollback()
		return err
	}
	return tx.Commit()
}

func sectionPosted(t *testing.T, d *sql.DB) int64 {
	t.Helper()
	var v int64
	if err := d.QueryRow(`SELECT COALESCE(SUM(qty), 0) FROM section_postings WHERE department_id = 1 AND item_id = 1`).Scan(&v); err != nil {
		t.Fatal(err)
	}
	return v
}

func sectionNet(t *testing.T, d *sql.DB) int64 {
	t.Helper()
	var v int64
	if err := d.QueryRow(`SELECT -COALESCE(SUM(delta), 0) FROM movements WHERE department_id = 1 AND item_id = 1`).Scan(&v); err != nil {
		t.Fatal(err)
	}
	return v
}

// checkSectionInvariants يتحقق بعد كل عملية من تطابق القسم مع حركاته.
func checkSectionInvariants(t *testing.T, d *sql.DB, mode, step string) {
	t.Helper()
	left := sectionLeft(t, d)
	posted := sectionPosted(t, d)
	net := sectionNet(t, d)
	if left < 0 {
		t.Fatalf("%s: رصيد القسم سالب: %d", step, left)
	}
	if mode == ModeNone {
		// لا تتبّع في وضع «بلا»: لا رصيد ولا ترحيل
		if left != 0 || posted != 0 {
			t.Fatalf("%s: وضع بلا تتبّع لكن الرصيد %d والمرحَّل %d", step, left, posted)
		}
		return
	}
	if left+posted != net {
		t.Fatalf("%s: الرصيد %d + المرحَّل %d = %d لا يساوي صافي الحركات %d", step, left, posted, left+posted, net)
	}
}

// ---------- حالات محددة ----------

func TestSectionNoneModeRefusesReturnAndPostsNothing(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, ModeNone)
	receive(t, d, 1000)
	if err := tryIssue(d, 100); err != nil {
		t.Fatal(err)
	}
	if err := tryReturn(d, 10); err == nil {
		t.Fatal("الترجيع في وضع بلا يجب أن يُرفض")
	}
	if err := trySectionPostAll(d, time.Now()); err != nil {
		t.Fatal(err)
	}
	checkSectionInvariants(t, d, ModeNone, "وضع بلا")
}

func TestSectionReturnModePostAllMovesRemainderAndIsIdempotent(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, ModeReturn)
	receive(t, d, 1000)
	if err := tryIssue(d, 400); err != nil {
		t.Fatal(err)
	}
	now := time.Date(2026, 12, 23, 20, 0, 0, 0, time.Local)
	if err := trySectionPostAll(d, now); err != nil {
		t.Fatal(err)
	}
	if left := sectionLeft(t, d); left != 0 || sectionPosted(t, d) != 400 {
		t.Fatalf("بعد الترحيل: الرصيد %d والمرحَّل %d والمتوقع 0 و400", left, sectionPosted(t, d))
	}
	if err := trySectionPostAll(d, now); err != nil {
		t.Fatal(err)
	}
	if sectionPosted(t, d) != 400 {
		t.Fatalf("الترحيل الثاني في اليوم نفسه لا يجب أن يغيّر المرحَّل: %d", sectionPosted(t, d))
	}
	checkSectionInvariants(t, d, ModeReturn, "بعد الترحيل المكرر")
}

func TestSectionReturnAfterPostingIsRefused(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, ModeReturn)
	receive(t, d, 500)
	if err := tryIssue(d, 200); err != nil {
		t.Fatal(err)
	}
	if err := trySectionPostAll(d, time.Now()); err != nil {
		t.Fatal(err)
	}
	if err := tryReturn(d, 1); err == nil {
		t.Fatal("ترجيع بعد الترحيل يجب أن يُرفض لأن المتبقي صفر")
	}
	checkSectionInvariants(t, d, ModeReturn, "بعد رفض الترجيع")
}

func TestSectionAutoPostWaitsForDueTime(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, ModeAuto)
	receive(t, d, 300)
	if err := tryIssue(d, 100); err != nil {
		t.Fatal(err)
	}
	before := time.Date(2026, 12, 23, 23, 0, 0, 0, time.Local)
	if err := trySectionAutoPost(d, before, "23:30"); err != nil {
		t.Fatal(err)
	}
	if sectionPosted(t, d) != 0 {
		t.Fatalf("قبل وقت الترحيل لا يجب أن يُرحَّل شيء: %d", sectionPosted(t, d))
	}
	after := time.Date(2026, 12, 23, 23, 45, 0, 0, time.Local)
	if err := trySectionAutoPost(d, after, "23:30"); err != nil {
		t.Fatal(err)
	}
	if sectionPosted(t, d) != 100 || sectionLeft(t, d) != 0 {
		t.Fatalf("بعد وقت الترحيل: المرحَّل %d والرصيد %d", sectionPosted(t, d), sectionLeft(t, d))
	}
	checkSectionInvariants(t, d, ModeAuto, "بعد الترحيل التلقائي")
}

func TestSectionAutoPostRejectsBadTime(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, ModeAuto)
	if err := trySectionAutoPost(d, time.Now(), "25:99"); err == nil {
		t.Fatal("وقت ترحيل غير صالح يجب أن يُرفض")
	}
}

// ---------- تشغيل عشوائي بجذر ثابت ----------

func TestSectionRandomOperationsKeepInvariants(t *testing.T) {
	for _, mode := range []string{ModeReturn, ModeAuto} {
		t.Run(mode, func(t *testing.T) {
			d := sectionDB(t)
			setMode(t, d, mode)
			receive(t, d, 100000)
			rng := rand.New(rand.NewSource(77))
			base := time.Date(2026, 12, 1, 0, 0, 0, 0, time.Local)
			const ops = 500
			success := 0
			for i := 0; i < ops; i++ {
				var err error
				switch rng.Intn(10) {
				case 0, 1, 2, 3:
					err = tryIssue(d, int64(1+rng.Intn(200)))
				case 4, 5, 6:
					err = tryReturn(d, int64(1+rng.Intn(120)))
				case 7:
					day := base.AddDate(0, 0, rng.Intn(30))
					err = trySectionPostAll(d, day.Add(time.Duration(rng.Intn(24))*time.Hour))
				default:
					day := base.AddDate(0, 0, rng.Intn(30))
					err = trySectionAutoPost(d, day.Add(time.Duration(rng.Intn(24))*time.Hour), "23:30")
				}
				if err == nil {
					success++
				}
				checkSectionInvariants(t, d, mode, fmt.Sprintf("العملية %d", i))
			}
			if success < ops/4 {
				t.Fatalf("نجحت %d عملية من %d فقط، والتشغيل لا يختبر شيئاً كافياً", success, ops)
			}
		})
	}
}

// ---------- ضغط متوسط مع سقف زمني ----------

func TestSectionStressWithinTimeBudget(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, ModeReturn)
	receive(t, d, 1000000)
	rng := rand.New(rand.NewSource(5))
	base := time.Date(2026, 12, 1, 0, 0, 0, 0, time.Local)
	start := time.Now()
	const ops = 1000
	for i := 0; i < ops; i++ {
		if rng.Intn(3) < 2 {
			_ = tryIssue(d, int64(1+rng.Intn(50)))
		} else {
			_ = tryReturn(d, int64(1+rng.Intn(30)))
		}
		if i%250 == 249 {
			_ = trySectionPostAll(d, base.AddDate(0, 0, i/250))
			checkSectionInvariants(t, d, ModeReturn, fmt.Sprintf("بعد %d عملية", i+1))
		}
	}
	if el := time.Since(start); el > 120*time.Second {
		t.Fatalf("الضغط أخذ %s وهو يتجاوز السقف 120 ثانية", el)
	}
}
