package services

import (
	"errors"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
)

// OpenExternal يفتح رابطاً في متصفح الجهاز. مسموح فقط لعناوين Google، لأي رابط آخر يُرفض.
func (s *InfoService) OpenExternal(url string) error {
	if !strings.HasPrefix(url, "https://www.google.com/") {
		return errors.New("الرابط غير مسموح به")
	}
	app := application.Get()
	if app == nil {
		return errors.New("تعذّر فتح المتصفح")
	}
	return app.Browser.OpenURL(url)
}
