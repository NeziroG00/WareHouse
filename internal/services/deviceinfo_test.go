package services

import (
	"runtime"
	"strings"
	"testing"
)

// اختبارات دوال قراءة معلومات الجهاز: كل دالة تُعطى مدخلات تقليدية وحالات حدّية.

func TestParseOSNameReadsPrettyName(t *testing.T) {
	cases := []struct {
		name, in, want string
	}{
		{"اسم كامل بين علامتي تنصيص", "NAME=\"Linux Mint\"\nPRETTY_NAME=\"Linux Mint 22.3\"\n", "Linux Mint 22.3"},
		{"بلا تنصيص", "PRETTY_NAME=Ubuntu 24.04\n", "Ubuntu 24.04"},
		{"سطر PRETTY_NAME أخير بلا سطر جديد", "NAME=x\nPRETTY_NAME=\"Debian\"", "Debian"},
		{"ملف فارغ يعود إلى نظام Go", "", "linux"},
		{"بلا PRETTY_NAME يعود إلى نظام Go", "NAME=\"X\"\nVERSION=\"1\"\n", "linux"},
		{"مسافات حول القيمة لا تدخل فيها", "PRETTY_NAME=\"  Fedora 41  \"\n", "  Fedora 41  "},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := parseOSName(c.in, "linux"); got != c.want {
				t.Fatalf("parseOSName = %q والمتوقع %q", got, c.want)
			}
		})
	}
}

func TestParseOSNameFallsBackToGOOSName(t *testing.T) {
	if got := parseOSName("", "windows"); got != "windows" {
		t.Fatalf("الاحتياط يجب أن يكون اسم نظام Go، والفعلي %q", got)
	}
}

func TestParseRAMConvertsKilobytesToGiB(t *testing.T) {
	cases := []struct {
		name, in, want string
	}{
		{"16 جيجابايت تقريباً", "MemTotal:       16273632 kB\nMemFree: 1 kB\n", "15.5 GiB"},
		{"8 جيجابايت بالضبط", "MemTotal: 8388608 kB\n", "8.0 GiB"},
		{"أقل من جيجابايت", "MemTotal: 524288 kB\n", "0.5 GiB"},
		{"سطر MemTotal بلا أرقام", "MemTotal:\n", ""},
		{"قيمة غير رقمية", "MemTotal: abc kB\n", ""},
		{"لا يوجد MemTotal", "MemFree: 100 kB\n", ""},
		{"ملف فارغ", "", ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := parseRAM(c.in); got != c.want {
				t.Fatalf("parseRAM = %q والمتوقع %q", got, c.want)
			}
		})
	}
}

func TestParseCPUReadsModelName(t *testing.T) {
	cases := []struct {
		name, in, want string
	}{
		{"سطر model name تقليدي", "processor\t: 0\nmodel name\t: Intel(R) Core(TM) i7-1365U\n", "Intel(R) Core(TM) i7-1365U"},
		{"أول سطر يكفي", "model name : AMD Ryzen 7\nmodel name : AMD Ryzen 7\n", "AMD Ryzen 7"},
		{"لا يوجد model name", "processor : 0\n", ""},
		{"ملف فارغ", "", ""},
		{"سطر بلا نقطتين", "model name\n", ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := parseCPU(c.in); got != c.want {
				t.Fatalf("parseCPU = %q والمتوقع %q", got, c.want)
			}
		})
	}
}

func TestDeviceReportsRuntimeFacts(t *testing.T) {
	m := deleteFixture(t)
	defer m.Close()
	d, err := NewInfoService(m).Device()
	if err != nil {
		t.Fatal(err)
	}
	if d.Arch != runtime.GOARCH {
		t.Fatalf("المعمارية = %q والمتوقع %q", d.Arch, runtime.GOARCH)
	}
	if d.Cores < 1 {
		t.Fatalf("عدد الأنوية يجب أن يكون 1 على الأقل: %d", d.Cores)
	}
	if d.OS == "" {
		t.Fatal("اسم النظام لا يجب أن يكون فارغاً")
	}
	if strings.ContainsAny(d.RAM, "\n\r") {
		t.Fatalf("قيمة الذاكرة لا يجب أن تحوي أسطراً: %q", d.RAM)
	}
}
