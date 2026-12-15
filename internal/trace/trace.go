// Package trace يسجّل استخدام البرنامج في ملف نصي (سطر JSON لكل حدث).
// الكتابة فورية حتى لا يضيع شيء عند تعطل البرنامج، وعند الإغلاق يُنسخ السجل إلى مجلد مختار.
package trace

import (
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

var (
	mu   sync.Mutex
	file *os.File
	dir  string
)

type entry struct {
	Time   string         `json:"time"`
	Op     string         `json:"op"`
	Input  any            `json:"input,omitempty"`
	Result any            `json:"result,omitempty"`
	Error  string         `json:"error,omitempty"`
	Data   map[string]any `json:"data,omitempty"`
}

// DefaultDir يعيد المجلد الافتراضي للسجلات داخل إعدادات المستخدم.
func DefaultDir() string {
	base, err := os.UserConfigDir()
	if err != nil || base == "" {
		base = os.TempDir()
	}
	return filepath.Join(base, "WareHouse", "logs")
}

// CopyLogToClipboard يفعّل نسخ سجل الاستخدام إلى الحافظة عند الإغلاق. معطّل حالياً، والكود باقٍ لإعادة تفعيله بتغيير القيمة.
const CopyLogToClipboard = false

// Text يعيد محتوى سجل اليوم كاملاً، لنسخه إلى الحافظة.
func Text() string {
	mu.Lock()
	defer mu.Unlock()
	if dir == "" {
		return ""
	}
	b, err := os.ReadFile(filepath.Join(dir, "usage-"+time.Now().Format("2006-01-02")+".log"))
	if err != nil {
		return ""
	}
	return string(b)
}

// DefaultCopyDir يعيد مجلد النسخ التلقائي عند الإغلاق إن لم يكن هناك مجلد نسخ ثانوي: Documents/WareHouse.
func DefaultCopyDir() string {
	home, err := os.UserHomeDir()
	if err != nil || home == "" {
		return ""
	}
	return filepath.Join(home, "Documents", "WareHouse")
}

// Init يفتح ملف اليوم في المجلد المحدد للإضافة إليه.
func Init(folder string) error {
	if err := os.MkdirAll(folder, 0o755); err != nil {
		return err
	}
	f, err := os.OpenFile(filepath.Join(folder, "usage-"+time.Now().Format("2006-01-02")+".log"),
		os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	mu.Lock()
	file, dir = f, folder
	mu.Unlock()
	write(entry{Op: "app.start"})
	return nil
}

func write(e entry) {
	mu.Lock()
	defer mu.Unlock()
	if file == nil {
		return
	}
	e.Time = time.Now().Format(time.RFC3339)
	b, err := json.Marshal(e)
	if err != nil {
		return
	}
	_, _ = file.Write(append(b, '\n'))
}

// Record يسجّل عملية على الدرج أو الذمم: مدخلاتها، وملخص نتيجتها، والخطأ إن وُجد.
func Record(op string, input, result any, err error) {
	e := entry{Op: op, Input: input, Result: result}
	if err != nil {
		e.Error = err.Error()
	}
	write(e)
}

// Event يسجّل حدثاً من الواجهة، مثل فتح نافذة أو اختيار نوع.
func Event(scope, action string, data map[string]any) {
	write(entry{Op: scope + "." + action, Data: data})
}

// Close يغلق الملف، وينسخ كل ملفات السجل إلى مجلد logs داخل المجلد المحدد إن وُجد.
func Close(copyTo string) error {
	mu.Lock()
	defer mu.Unlock()
	if file != nil {
		last := entry{Op: "app.stop", Time: time.Now().Format(time.RFC3339)}
		if b, err := json.Marshal(last); err == nil {
			_, _ = file.Write(append(b, '\n'))
		}
		_ = file.Close()
		file = nil
	}
	if copyTo == "" || dir == "" {
		return nil
	}
	dst := filepath.Join(copyTo, "logs")
	if err := os.MkdirAll(dst, 0o755); err != nil {
		return err
	}
	names, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	for _, n := range names {
		if n.IsDir() || !strings.HasPrefix(n.Name(), "usage-") {
			continue
		}
		if err := copyFile(filepath.Join(dir, n.Name()), filepath.Join(dst, n.Name())); err != nil {
			return err
		}
	}
	return nil
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	out, err := os.Create(dst)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	return out.Close()
}
