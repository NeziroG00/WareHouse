package db

import (
	"path/filepath"
	"testing"
)

// الترحيل v11 يضيف sub_type ويصنّف الترجيعات القديمة من ملاحظتها، دون تغيير النوع أو الكمية.

func TestV11FreshDatabaseHasSubTypeColumn(t *testing.T) {
	m, err := NewManager(filepath.Join(t.TempDir(), "fresh.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer m.Close()
	d := m.DB()

	var version int
	if err := d.QueryRow("PRAGMA user_version").Scan(&version); err != nil {
		t.Fatal(err)
	}
	if version != LatestVersion || LatestVersion < 11 {
		t.Fatalf("الإصدار يجب أن يطابق LatestVersion (%d) والفعلي %d", LatestVersion, version)
	}
	var n int
	if err := d.QueryRow(`SELECT COUNT(*) FROM pragma_table_info('movements') WHERE name='sub_type'`).Scan(&n); err != nil || n != 1 {
		t.Fatalf("عمود sub_type غير موجود: n=%d err=%v", n, err)
	}
}

func TestV11UpgradeClassifiesOldReturnsOnly(t *testing.T) {
	m, err := NewManager(filepath.Join(t.TempDir(), "upgrade.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer m.Close()
	d := m.DB()

	// نعيد القاعدة إلى ما قبل v11 كما كانت عند المستخدم
	if _, err := d.Exec(`PRAGMA foreign_keys = OFF`); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`ALTER TABLE movements DROP COLUMN sub_type`); err != nil {
		t.Fatal(err)
	}
	// جدول الإعادة تسمية أنشأه v12 ويجب إسقاطه مع v11+ قبل إعادة تشغيل الترقية
	if _, err := d.Exec(`DROP TABLE IF EXISTS cash_customer_renames`); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`PRAGMA user_version = 10`); err != nil {
		t.Fatal(err)
	}
	rows := []struct{ typ, delta, note string }{
		{"in", "2000", "ترجيع من القسم: ربع دجاجة"}, // ترجيع قديم: يجب أن يُصنَّف
		{"in", "5000", "توريد من المورد"},           // توريد عادي: لا يُصنَّف
		{"out", "-1000", "ترجيع من القسم: خطأ"},     // نوع out وإن ذكر الترجيع: لا يُصنَّف
	}
	for _, r := range rows {
		if _, err := d.Exec(`INSERT INTO movements(user_id,item_id,warehouse_id,type,delta,balance_after,note) VALUES(1,1,1,?,`+r.delta+`,1,?)`, r.typ, r.note); err != nil {
			t.Fatal(err)
		}
	}

	if err := migrate(d); err != nil {
		t.Fatalf("الترقية يجب أن تنجح: %v", err)
	}

	got := map[string]string{}
	mrows, err := d.Query(`SELECT note, sub_type FROM movements`)
	if err != nil {
		t.Fatal(err)
	}
	for mrows.Next() {
		var note, sub string
		if err := mrows.Scan(&note, &sub); err != nil {
			t.Fatal(err)
		}
		got[note] = sub
	}
	mrows.Close()

	want := map[string]string{
		"ترجيع من القسم: ربع دجاجة": "return",
		"توريد من المورد":           "",
		"ترجيع من القسم: خطأ":       "",
	}
	for note, sub := range want {
		if got[note] != sub {
			t.Errorf("sub_type للملاحظة %q = %q والمتوقع %q", note, got[note], sub)
		}
	}

	// إعادة التشغيل آمنة: لا خطأ ولا تغيير
	if err := migrate(d); err != nil {
		t.Fatalf("إعادة الترقية يجب ألا تفشل: %v", err)
	}
	var returns int
	if err := d.QueryRow(`SELECT COUNT(*) FROM movements WHERE sub_type='return'`).Scan(&returns); err != nil || returns != 1 {
		t.Fatalf("عدد الترجيعات بعد إعادة التشغيل يجب أن يبقى 1: %d %v", returns, err)
	}
}
