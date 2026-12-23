package stock

import (
	"database/sql"
	"fmt"
	"math/rand"
	"testing"
	"time"
)

// اختبارات متانة المخزن: حالات حدّية، وثوابت تُفحص بعد كل عملية، وتشغيل عشوائي بجذر ثابت.
// كل عملية تُنفَّذ داخل معاملة وتتراجع عند الخطأ، فالفشل المتوقع لا يترك أثراً.

func tryReceive(d *sql.DB, qty int64) error {
	tx, err := d.Begin()
	if err != nil {
		return err
	}
	if _, err := Apply(tx, Entry{ItemID: 1, Delta: qty, Type: TypeIn}); err != nil {
		tx.Rollback()
		return err
	}
	return tx.Commit()
}

func tryIssue(d *sql.DB, qty int64) error {
	tx, err := d.Begin()
	if err != nil {
		return err
	}
	if _, err := Apply(tx, Entry{ItemID: 1, Delta: -qty, Type: TypeOut, DepartmentID: 1}); err != nil {
		tx.Rollback()
		return err
	}
	if err := TrackIssue(tx, 1, 1, qty); err != nil {
		tx.Rollback()
		return err
	}
	return tx.Commit()
}

func tryReturn(d *sql.DB, qty int64) error {
	tx, err := d.Begin()
	if err != nil {
		return err
	}
	if _, err := Return(tx, 1, 1, qty, ""); err != nil {
		tx.Rollback()
		return err
	}
	return tx.Commit()
}

func tryDelete(d *sql.DB, id int64) error {
	tx, err := d.Begin()
	if err != nil {
		return err
	}
	if err := DeleteMovement(tx, id); err != nil {
		tx.Rollback()
		return err
	}
	return tx.Commit()
}

func tryCorrect(d *sql.DB, id int64) error {
	tx, err := d.Begin()
	if err != nil {
		return err
	}
	if err := CorrectMovement(tx, id); err != nil {
		tx.Rollback()
		return err
	}
	return tx.Commit()
}

// checkInvariants يتحقق بعد كل عملية من أن الأرصدة متسقة مع سجل الحركات.
func checkInvariants(t *testing.T, d *sql.DB, step string) {
	t.Helper()
	var bal, sum int64
	if err := d.QueryRow(`SELECT balance FROM items WHERE id = 1`).Scan(&bal); err != nil {
		t.Fatalf("%s: %v", step, err)
	}
	if err := d.QueryRow(`SELECT COALESCE(SUM(delta), 0) FROM movements WHERE item_id = 1`).Scan(&sum); err != nil {
		t.Fatalf("%s: %v", step, err)
	}
	if bal != sum {
		t.Fatalf("%s: رصيد المخزن %d لا يساوي مجموع الحركات %d", step, bal, sum)
	}
	if bal < 0 {
		t.Fatalf("%s: رصيد المخزن سالب: %d", step, bal)
	}
	var sec, secExpected int64
	if err := d.QueryRow(`SELECT COALESCE(SUM(qty), 0) FROM section_stock WHERE department_id = 1 AND item_id = 1`).Scan(&sec); err != nil {
		t.Fatalf("%s: %v", step, err)
	}
	if err := d.QueryRow(`SELECT -COALESCE(SUM(delta), 0) FROM movements WHERE department_id = 1 AND item_id = 1`).Scan(&secExpected); err != nil {
		t.Fatalf("%s: %v", step, err)
	}
	if sec < 0 {
		t.Fatalf("%s: رصيد القسم سالب: %d", step, sec)
	}
	if sec != secExpected {
		t.Fatalf("%s: رصيد القسم %d لا يساوي صافي حركاته %d", step, sec, secExpected)
	}
}

func randomMovementID(t *testing.T, d *sql.DB, rng *rand.Rand) int64 {
	t.Helper()
	var n int
	if err := d.QueryRow(`SELECT COUNT(*) FROM movements`).Scan(&n); err != nil {
		t.Fatal(err)
	}
	if n == 0 {
		return 0
	}
	var id int64
	if err := d.QueryRow(`SELECT id FROM movements ORDER BY id LIMIT 1 OFFSET ?`, rng.Intn(n)).Scan(&id); err != nil {
		t.Fatal(err)
	}
	return id
}

// ---------- حالات حدّية محددة ----------

func TestStockRejectsZeroAndOverdraw(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, "return")
	receive(t, d, 100)
	if err := tryReceive(d, 0); err == nil {
		t.Fatal("استلام صفر يجب أن يُرفض")
	}
	if err := tryIssue(d, 101); err == nil {
		t.Fatal("صرف أكثر من الرصيد يجب أن يُرفض")
	}
	if itemBalance(t, d) != 100 {
		t.Fatalf("الرصيد تغيّر رغم الرفض: %d", itemBalance(t, d))
	}
	checkInvariants(t, d, "بعد الرفض")
}

func TestStockIssueExactBalanceLeavesZero(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, "return")
	receive(t, d, 250)
	if err := tryIssue(d, 250); err != nil {
		t.Fatalf("صرف كامل الرصيد يجب أن ينجح: %v", err)
	}
	if itemBalance(t, d) != 0 {
		t.Fatalf("الرصيد بعد الصرف الكامل = %d", itemBalance(t, d))
	}
	checkInvariants(t, d, "بعد الصرف الكامل")
}

func TestStockReturnCannotExceedRemaining(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, "return")
	receive(t, d, 1000)
	if err := tryIssue(d, 600); err != nil {
		t.Fatal(err)
	}
	if err := tryReturn(d, 601); err == nil {
		t.Fatal("ترجيع أكثر من المتبقي عند القسم يجب أن يُرفض")
	}
	if err := tryReturn(d, 600); err != nil {
		t.Fatalf("ترجيع المتبقي كاملاً يجب أن ينجح: %v", err)
	}
	if q, _ := sectionQty(d, 1, 1); q != 0 {
		t.Fatalf("رصيد القسم بعد الترجيع الكامل = %d", q)
	}
	checkInvariants(t, d, "بعد الترجيع الكامل")
}

func TestStockDeleteUnknownMovementErrors(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, "return")
	receive(t, d, 10)
	if err := tryDelete(d, 999999); err == nil {
		t.Fatal("حذف حركة غير موجودة يجب أن يُرفض")
	}
	checkInvariants(t, d, "بعد حذف غير موجود")
}

func TestStockCorrectionTwiceIsRefused(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, "return")
	receive(t, d, 500)
	if err := tryIssue(d, 100); err != nil {
		t.Fatal(err)
	}
	id := lastMovement(t, d, "out", 1)
	if err := tryCorrect(d, id); err != nil {
		t.Fatalf("أول تصحيح يجب أن ينجح: %v", err)
	}
	if err := tryCorrect(d, id); err == nil {
		t.Fatal("التصحيح الثاني للحركة نفسها يجب أن يُرفض")
	}
	checkInvariants(t, d, "بعد التصحيح المزدوج")
}

// ---------- ثوابت تحت تشغيل عشوائي بجذر ثابت (قابل للتكرار) ----------

func TestStockRandomOperationsKeepInvariants(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, "return")
	rng := rand.New(rand.NewSource(20260101))
	const ops = 600
	success := 0
	for i := 0; i < ops; i++ {
		var err error
		switch rng.Intn(10) {
		case 0, 1, 2:
			err = tryReceive(d, int64(1+rng.Intn(500)))
		case 3, 4, 5:
			err = tryIssue(d, int64(1+rng.Intn(300)))
		case 6:
			err = tryReturn(d, int64(1+rng.Intn(100)))
		case 7:
			if id := randomMovementID(t, d, rng); id > 0 {
				err = tryDelete(d, id)
			}
		case 8:
			if id := randomMovementID(t, d, rng); id > 0 {
				err = tryCorrect(d, id)
			}
		default:
			err = tryReceive(d, int64(1+rng.Intn(50)))
		}
		if err == nil {
			success++
		}
		checkInvariants(t, d, fmt.Sprintf("العملية رقم %d", i))
	}
	// حماية من اختبار فارغ: يجب أن تنجح نسبة معقولة من العمليات فعلاً
	if success < ops/4 {
		t.Fatalf("نجحت %d عملية فقط من %d، والتشغيل لا يختبر شيئاً كافياً", success, ops)
	}
}

// ---------- ضغط متوسط مع سقف زمني ----------

func TestStockStressBatchesWithinTimeBudget(t *testing.T) {
	d := sectionDB(t)
	setMode(t, d, "return")
	rng := rand.New(rand.NewSource(7))
	const ops = 1500
	start := time.Now()
	for i := 0; i < ops; i++ {
		if rng.Intn(2) == 0 {
			_ = tryReceive(d, int64(1+rng.Intn(200)))
		} else {
			_ = tryIssue(d, int64(1+rng.Intn(100)))
		}
		if i%500 == 499 {
			checkInvariants(t, d, fmt.Sprintf("بعد %d عملية", i+1))
		}
	}
	checkInvariants(t, d, "نهاية الضغط")
	if el := time.Since(start); el > 120*time.Second {
		t.Fatalf("الضغط أخذ %s وهو يتجاوز السقف 120 ثانية", el)
	}
}
