package services

import (
	"testing"

	"warehouse-app/internal/db"
)

func TestAppInfoReportsSchemaAndUpgradeRange(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	info, err := NewInfoService(m).Get()
	if err != nil {
		t.Fatal(err)
	}
	if info.Name != "WareHouse" {
		t.Fatalf("الاسم = %q", info.Name)
	}
	if info.Version == "" {
		t.Fatal("الإصدار فارغ")
	}
	if info.DBVersion != db.LatestVersion || info.LatestDBVersion != db.LatestVersion {
		t.Fatalf("إصدار القاعدة %d والأحدث %d والمتوقع %d", info.DBVersion, info.LatestDBVersion, db.LatestVersion)
	}
	if info.UpgradeFrom != 1 {
		t.Fatalf("الترقية تبدأ من %d والمتوقع 1", info.UpgradeFrom)
	}
}
