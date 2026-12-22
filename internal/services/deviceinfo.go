package services

import (
	"os"
	"runtime"
	"strconv"
	"strings"
)

// DeviceInfo معلومات الجهاز كما تُعرض في تبويب «الجهاز».
type DeviceInfo struct {
	OS       string `json:"os"`
	Arch     string `json:"arch"`
	CPU      string `json:"cpu"`
	Cores    int    `json:"cores"`
	RAM      string `json:"ram"`
	Hostname string `json:"hostname"`
}

// Device يقرأ معلومات الجهاز الحالي. أي حقل لا يُقرأ يبقى فارغاً ولا يُعدّ خطأً.
func (s *InfoService) Device() (*DeviceInfo, error) {
	host, _ := os.Hostname()
	rel, _ := os.ReadFile("/etc/os-release")
	mem, _ := os.ReadFile("/proc/meminfo")
	cpu, _ := os.ReadFile("/proc/cpuinfo")
	return &DeviceInfo{
		OS:       parseOSName(string(rel), runtime.GOOS),
		Arch:     runtime.GOARCH,
		CPU:      parseCPU(string(cpu)),
		Cores:    runtime.NumCPU(),
		RAM:      parseRAM(string(mem)),
		Hostname: host,
	}, nil
}

// parseOSName يستخرج اسم النظام من محتوى /etc/os-release، ويعود إلى نظام Go إن لم يوجد.
func parseOSName(osRelease, goos string) string {
	for _, line := range strings.Split(osRelease, "\n") {
		if v, ok := strings.CutPrefix(line, "PRETTY_NAME="); ok {
			return strings.Trim(v, `"`)
		}
	}
	return goos
}

// parseRAM يحوّل سطر MemTotal من /proc/meminfo إلى جيجابايت بمنزلة عشرية واحدة.
func parseRAM(meminfo string) string {
	for _, line := range strings.Split(meminfo, "\n") {
		if rest, ok := strings.CutPrefix(line, "MemTotal:"); ok {
			fields := strings.Fields(rest)
			if len(fields) == 0 {
				return ""
			}
			kb, err := strconv.ParseFloat(fields[0], 64)
			if err != nil {
				return ""
			}
			return strconv.FormatFloat(kb/1024/1024, 'f', 1, 64) + " GiB"
		}
	}
	return ""
}

// parseCPU يقرأ اسم المعالج من سطر model name في /proc/cpuinfo.
func parseCPU(cpuinfo string) string {
	for _, line := range strings.Split(cpuinfo, "\n") {
		if rest, ok := strings.CutPrefix(line, "model name"); ok {
			if i := strings.Index(rest, ":"); i >= 0 {
				return strings.TrimSpace(rest[i+1:])
			}
		}
	}
	return ""
}
