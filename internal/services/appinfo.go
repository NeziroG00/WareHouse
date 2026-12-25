package services

import (
	"database/sql"

	"warehouse-app/internal/db"
)

// appVersion يُضبط تلقائياً من آخر وسم Git بواسطة scripts/set-version.sh قبل البناء.
const appVersion = "0.7.9.99"

// appDeveloper اسم المطوّر، ويُعرض في صفحة معلومات البرنامج.
const appDeveloper = "FistortDev"

// appDescription وصف البرنامج الذي يظهر في قسم المعلومات.
const appDescription = "نظام لإدارة مخزن المطعم والصندوق والذمم، يعمل على جهاز واحد دون اتصال بالإنترنت."

// appCredits قائمة الشكر والمساهمات، تُعبّأ لاحقاً من صاحب المشروع.
var appCredits = []string{}

// بيانات التواصل تُملأ قبل الإصدار. الحقل الفارغ لا يظهر في الواجهة.
const (
	appEmail    = "fistort.games.dev@gmail.com"
	appPhone    = ""
	appWhatsApp = ""
	appTelegram = "Fistort"
)

// AppInfo معلومات البرنامج كما تُعرض في صفحة المطوّر.
type AppInfo struct {
	Name            string   `json:"name"`
	Version         string   `json:"version"`
	Developer       string   `json:"developer"`
	Description     string   `json:"description"`
	DBVersion       int      `json:"dbVersion"`
	LatestDBVersion int      `json:"latestDbVersion"`
	UpgradeFrom     int      `json:"upgradeFrom"`
	Credits         []string `json:"credits"`
	Email           string   `json:"email"`
	Phone           string   `json:"phone"`
	WhatsApp        string   `json:"whatsapp"`
	Telegram        string   `json:"telegram"`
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
		Description:     appDescription,
		DBVersion:       dbv,
		LatestDBVersion: db.LatestVersion,
		UpgradeFrom:     1,
		Credits:         appCredits,
		Email:           appEmail,
		Phone:           appPhone,
		WhatsApp:        appWhatsApp,
		Telegram:        appTelegram,
	}, nil
}
