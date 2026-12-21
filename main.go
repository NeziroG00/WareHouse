package main

import (
	"embed"
	"log"
	"os"
	"path/filepath"
	"warehouse-app/internal/backup"
	"warehouse-app/internal/trace"

	"github.com/wailsapp/wails/v3/pkg/application"

	"warehouse-app/internal/cash"
	"warehouse-app/internal/db"
	"warehouse-app/internal/services"
)

//go:embed build/appicon.ico
var appIcon []byte

//go:embed all:frontend/dist
var assets embed.FS

const appTitle = "إدارة مخازن المطعم"

func dataDir() (string, error) {
	base, err := os.UserConfigDir() // ويندوز: %AppData% ، لينكس: ~/.config
	if err != nil {
		return "", err
	}
	dir := filepath.Join(base, "RestaurantWarehouse")
	return dir, os.MkdirAll(dir, 0o755)
}

func main() {
	dir, err := dataDir()
	if err != nil {
		log.Fatal("تعذّر تحديد مجلد بيانات التطبيق: ", err)
	}
	m, err := db.NewManager(filepath.Join(dir, "warehouse.db"))
	if err != nil {
		log.Fatal("تعذّر فتح قاعدة البيانات: ", err)
	}
	defer m.Close()

	// نسخة احتياطية يومية تلقائية (مرة واحدة لكل يوم عند فتح البرنامج)
	if err := backup.EnsureDaily(m); err != nil {
		log.Println("تعذّر إنشاء النسخة الاحتياطية اليومية:", err)
	}

	_ = trace.Init(trace.DefaultDir())
	// الترحيل التلقائي للأقسام: يفحص كل دقيقة في الخلفية
	services.StartAutoPost(m)
	app := application.New(application.Options{
		OnShutdown: func() {
			_ = trace.Close("")
			// عند الإغلاق يُنسخ محتوى سجل اليوم إلى الحافظة لتلصقه حيث تريد
			if trace.CopyLogToClipboard {
				application.Get().Clipboard.SetText(trace.Text())
			}
		},
		Name:        "WareHouse",
		Description: "برنامج بسيط لإدارة المستودعات والأصناف وحركات المخزون",
		Icon:        appIcon,
		KeyBindings: map[string]func(application.Window){
			"F11": func(window application.Window) {
				window.ToggleFullscreen()
			},
		},
		Services: []application.Service{
			application.NewService(services.NewWarehouseService(m)),
			application.NewService(services.NewDepartmentService(m)),
			application.NewService(services.NewItemService(m)),
			application.NewService(services.NewMovementService(m)),
			application.NewService(services.NewInventoryService(m)),
			application.NewService(services.NewDashboardService(m)),
			application.NewService(services.NewSettingsService(m)),
			application.NewService(services.NewBackupService(m)),
			application.NewService(services.NewReportService(m)),
			application.NewService(services.NewExportService(m)),
			application.NewService(services.NewThermalService()),
			application.NewService(services.NewSectionService(m)),
			application.NewService(services.NewAdminService(m)),
			application.NewService(services.NewLockService(m)),
			application.NewService(services.NewInfoService(m)),
			// الصندوق (BoxMUT سابقاً): انظر internal/cash
			application.NewService(cash.NewCashSessionService(m)),
			application.NewService(cash.NewCashExpenseService(m)),
			application.NewService(cash.NewCashCorrectionService(m)),
			application.NewService(cash.NewCashReportService(m)),
			application.NewService(cash.NewCashExportService(m)),
			application.NewService(cash.NewCashSettingsService(m)),
			application.NewService(cash.NewCashCustomerBalanceService(m)),
		},
		Assets: application.AssetOptions{
			Handler: application.AssetFileServerFS(assets),
		},
	})

	opts := application.WebviewWindowOptions{
		Title:     appTitle,
		Width:     1320,
		Height:    820,
		MinWidth:  1024,
		MinHeight: 680,
		Frameless: true,
		URL:       "/",
		Windows: application.WindowsWindow{
			// سحب أصلي دقيق عبر CSS app-region (يتولاه النظام: سحب وتكبير بالنقر المزدوج)
			NonClientRegionSupport: true,
		},
		Linux: application.LinuxWindow{
			Icon: appIcon,
		},
	}
	app.Window.NewWithOptions(opts)

	roundWindowCorners(appTitle) // حواف مستديرة على ويندوز 11 (انظر corners_windows.go)

	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
