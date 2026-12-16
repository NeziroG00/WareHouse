// Package thermal يرسل بيانات ESC/POS الخام إلى الطابعة الحرارية.
package thermal

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"net"
	"os/exec"
	"runtime"
	"strings"
	"time"
)

const (
	defaultPort  = "9100"
	maxBytes     = 4 << 20 // 4 ميغابايت حد أقصى لفاتورة واحدة
	dialTimeout  = 5 * time.Second
	writeTimeout = 15 * time.Second
	cupsTimeout  = 30 * time.Second
)

// Target نوع الاتصال بالطابعة وعنوانها بعد التحليل.
type Target struct {
	Kind string // "tcp" أو "cups"
	Addr string // host:port للشبكة، أو اسم الطابعة في CUPS
}

// ParseTarget يحلل الصيغ المدعومة:
// "tcp:192.168.1.50" (المنفذ 9100 افتراضياً)، "tcp:192.168.1.50:9100"، "cups:اسم_الطابعة".
func ParseTarget(s string) (Target, error) {
	kind, rest, ok := strings.Cut(strings.TrimSpace(s), ":")
	rest = strings.TrimSpace(rest)
	if !ok || rest == "" {
		return Target{}, errors.New("صيغة عنوان الطابعة غير صحيحة (مثال: tcp:192.168.1.50 أو cups:اسم_الطابعة)")
	}
	switch strings.ToLower(strings.TrimSpace(kind)) {
	case "tcp":
		host, port, err := net.SplitHostPort(rest)
		if err != nil {
			host, port = rest, defaultPort
		}
		if host == "" {
			return Target{}, errors.New("عنوان IP الطابعة فارغ")
		}
		return Target{Kind: "tcp", Addr: net.JoinHostPort(host, port)}, nil
	case "cups":
		if strings.HasPrefix(rest, "-") {
			return Target{}, errors.New("اسم الطابعة لا يبدأ بالرمز -")
		}
		return Target{Kind: "cups", Addr: rest}, nil
	}
	return Target{}, fmt.Errorf("نوع الاتصال %q غير مدعوم", kind)
}

// Send يرسل البيانات كما هي إلى الطابعة.
func Send(t Target, data []byte) error {
	if len(data) == 0 {
		return errors.New("لا توجد بيانات للطباعة")
	}
	if len(data) > maxBytes {
		return errors.New("حجم الفاتورة كبير جداً")
	}
	switch t.Kind {
	case "tcp":
		return sendTCP(t.Addr, data)
	case "cups":
		return sendCUPS(t.Addr, data)
	}
	return errors.New("نوع اتصال غير معروف")
}

func sendTCP(addr string, data []byte) error {
	conn, err := net.DialTimeout("tcp", addr, dialTimeout)
	if err != nil {
		return fmt.Errorf("تعذّر الاتصال بالطابعة %s: %w", addr, err)
	}
	defer conn.Close()
	_ = conn.SetWriteDeadline(time.Now().Add(writeTimeout))
	if _, err := conn.Write(data); err != nil {
		return fmt.Errorf("تعذّر إرسال البيانات إلى الطابعة: %w", err)
	}
	return nil
}

func sendCUPS(name string, data []byte) error {
	if runtime.GOOS == "windows" {
		return errors.New("الطباعة عبر CUPS متاحة على لينكس فقط، استخدم tcp على ويندوز")
	}
	ctx, cancel := context.WithTimeout(context.Background(), cupsTimeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "lp", "-d", name, "-o", "raw", "-")
	cmd.Stdin = bytes.NewReader(data)
	out, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("فشلت الطباعة عبر CUPS: %s", strings.TrimSpace(string(out)))
	}
	return nil
}
