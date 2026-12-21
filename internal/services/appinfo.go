package services

import (
	"database/sql"

	"warehouse-app/internal/db"
)

// appVersion يُضبط تلقائياً من آخر وسم Git بواسطة scripts/set-version.sh قبل البناء.
const appVersion = "backup-work-before-reset"

// appDeveloper اسم المطوّر، ويُعرض في صفحة معلومات البرنامج.
const appDeveloper = "FistortDev"

// appCredits قائمة الشكر والمساهمات، تُعبّأ لاحقاً من صاحب المشروع.
var appCredits = []string{}

// AppInfo معلومات البرنامج كما تُعرض في صفحة المطوّر.
type AppInfo struct {
	Name            string   `json:"name"`
	Version         string   `json:"version"`
	Developer       string   `json:"developer"`
	DBVersion       int      `json:"dbVersion"`
	LatestDBVersion int      `json:"latestDbVersion"`
	UpgradeFrom     int      `json:"upgradeFrom"`
	Credits         []string `json:"credits"`
}

// InfoService يعيد معلومات البرنامج وحالة قاعدة البيانات الحالية.
type InfoService struct{ base }

func NewInfoService(m *db.Manager) *InfoService { return &InfoService{base{m}} }

// Get يعيد الاسم والإصدار والمطوّر، وإصدار قاعدة البيانات الحالي، والإصدارات التي يُرقّى منها إلى الأحدث.
func (s *InfoService) Get() (*AppInfo, error) {
	var dbv int
	if err := s.m.DB().QueryRow(`PRAGMA user_version`).Scan(&dbv); err != nil && err != sql.ErrNoRows {
		return nil, err
	}
	return &AppInfo{
		Name:            "WareHouse",
		Version:         appVersion,
		Developer:       appDeveloper,
		DBVersion:       dbv,
		LatestDBVersion: db.LatestVersion,
		UpgradeFrom:     1,
		Credits:         appCredits,
	}, nil
}
