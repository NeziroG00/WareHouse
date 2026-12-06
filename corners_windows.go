//go:build windows

package main

import (
	"syscall"
	"time"
	"unsafe"
)

const (
	dwmwaWindowCornerPreference = 33 // DWMWA_WINDOW_CORNER_PREFERENCE
	dwmwcpRound                 = 2  // DWMWCP_ROUND
)

var (
	user32                    = syscall.NewLazyDLL("user32.dll")
	dwmapi                    = syscall.NewLazyDLL("dwmapi.dll")
	procFindWindowW           = user32.NewProc("FindWindowW")
	procDwmSetWindowAttribute = dwmapi.NewProc("DwmSetWindowAttribute")
)

// roundWindowCorners يطلب من مدير نوافذ ويندوز 11 (DWM) حواف مستديرة للنافذة بلا إطار.
// تُحذف الاستدارة تلقائياً عند التكبير. على ويندوز 10 يفشل الطلب بصمت ولا يضر.
// نبحث عن النافذة بعنوانها لأنها تُنشأ عند تشغيل التطبيق، فنحاول بضع ثوانٍ.
func roundWindowCorners(title string) {
	t, err := syscall.UTF16PtrFromString(title)
	if err != nil {
		return
	}
	go func() {
		for i := 0; i < 100; i++ {
			hwnd, _, _ := procFindWindowW.Call(0, uintptr(unsafe.Pointer(t)))
			if hwnd != 0 {
				pref := int32(dwmwcpRound)
				_, _, _ = procDwmSetWindowAttribute.Call(
					hwnd,
					dwmwaWindowCornerPreference,
					uintptr(unsafe.Pointer(&pref)),
					unsafe.Sizeof(pref),
				)
				return
			}
			time.Sleep(100 * time.Millisecond)
		}
	}()
}
