// Package services يحتوي خدمات Wails المكشوفة للواجهة.
package services

import (
	"errors"
	"strings"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"

	"warehouse-app/internal/db"
	"warehouse-app/internal/stock"
	"warehouse-app/internal/units"
)

type base struct{ m *db.Manager }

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

func friendly(err error) error {
	if err == nil {
		return nil
	}
	msg := err.Error()
	switch {
	case strings.Contains(msg, "UNIQUE constraint failed"):
		return errors.New("هذا الاسم مستخدم مسبقاً")
	case strings.Contains(msg, "FOREIGN KEY constraint failed"):
		return errors.New("العنصر مرتبط ببيانات أخرى")
	case strings.Contains(msg, "CHECK constraint failed"):
		return errors.New("قيمة غير صالحة")
	}
	return err
}

func placeholders(n int) string {
	return strings.TrimSuffix(strings.Repeat("?,", n), ",")
}

func cleanName(s, label string) (string, error) {
	s = strings.TrimSpace(s)
	if s == "" {
		return "", errors.New(label + " مطلوب")
	}
	if len([]rune(s)) > 100 {
		return "", errors.New(label + " طويل جداً")
	}
	return s, nil
}

// parseISO يقبل أي صيغة RFC3339 ويعيدها بصيغة القاعدة (UTC بدقة الثانية).
func parseISO(s string) (string, error) {
	if s == "" {
		return "", nil
	}
	t, err := time.Parse(time.RFC3339, s)
	if err != nil {
		return "", errors.New("تاريخ غير صالح")
	}
	return t.UTC().Format("2006-01-02T15:04:05Z"), nil
}

func likeEscape(s string) string {
	r := strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)
	return "%" + r.Replace(s) + "%"
}

// loadUnitMap يحمّل وحدات مجموعة أصناف (الأكبر أولاً).
func loadUnitMap(q stock.Q, ids []int64) (map[int64][]units.Unit, error) {
	out := map[int64][]units.Unit{}
	const chunk = 500
	for start := 0; start < len(ids); start += chunk {
		end := start + chunk
		if end > len(ids) {
			end = len(ids)
		}
		part := ids[start:end]
		args := make([]any, len(part))
		for i, id := range part {
			args[i] = id
		}
		rows, err := q.Query(`SELECT item_id, id, name, factor FROM item_units
			WHERE item_id IN (`+placeholders(len(part))+`) ORDER BY item_id, factor DESC`, args...)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var itemID int64
			var u units.Unit
			if err := rows.Scan(&itemID, &u.ID, &u.Name, &u.Factor); err != nil {
				rows.Close()
				return nil, err
			}
			out[itemID] = append(out[itemID], u)
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return nil, err
		}
		rows.Close()
	}
	return out, nil
}

// pickFolder يفتح نافذة اختيار مجلد. يعيد "" إذا ألغى المستخدم.
func pickFolder(title string) (string, error) {
	return application.Get().Dialog.OpenFile().
		SetTitle(title).
		CanChooseDirectories(true).
		CanChooseFiles(false).
		PromptForSingleSelection()
}
