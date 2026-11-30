package services

// هذا الملف هو الوحيد الذي يلمس واجهة نوافذ الحوار في Wails v3.
// إن اختلفت أسماء الدوال في إصدارك فعدّل هذين الموضعين فقط.

import "github.com/wailsapp/wails/v3/pkg/application"

// pickSaveFile يفتح نافذة «حفظ باسم». يعيد "" إذا ألغى المستخدم.
func pickSaveFile(title, defaultName, filterName, pattern string) (string, error) {
	return application.Get().Dialog.SaveFile().
		SetMessage(title).
		SetFilename(defaultName).
		AddFilter(filterName, pattern).
		PromptForSingleSelection()
}

// pickOpenFile يفتح نافذة اختيار ملف. يعيد "" إذا ألغى المستخدم.
func pickOpenFile(title string) (string, error) {
	return application.Get().Dialog.OpenFile().
		SetTitle(title).
		AddFilter("نسخة احتياطية (*.db)", "*.db").
		PromptForSingleSelection()
}
