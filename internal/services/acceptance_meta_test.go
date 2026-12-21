package services

import (
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// اختبار للاختبارات: كل فلتر يذكره scripts/acceptance.sh يجب أن يطابق اختباراً حقيقياً،
// وإلا فإن البوابة ستمر دون أن تختبر شيئاً. كما يتحقق أن المحلل وجد الأسطر فعلاً.
var (
	runLineRe  = regexp.MustCompile(`(?m)^run_go_tests\s+"[^"]*"\s+(\S+)\s+"([^"]+)"`)
	testFuncRe = regexp.MustCompile(`(?m)^func (Test\w+)\(`)
)

func testNamesUnder(t *testing.T, root, pkg string) []string {
	t.Helper()
	base := filepath.Join(root, strings.TrimPrefix(pkg, "./"))
	recursive := strings.HasSuffix(base, "/...")
	base = strings.TrimSuffix(base, "/...")
	base = strings.TrimSuffix(base, "/")
	var names []string
	err := filepath.WalkDir(base, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if path != base && !recursive {
				return filepath.SkipDir
			}
			return nil
		}
		if !strings.HasSuffix(path, "_test.go") {
			return nil
		}
		src, rerr := os.ReadFile(path)
		if rerr != nil {
			return rerr
		}
		for _, m := range testFuncRe.FindAllStringSubmatch(string(src), -1) {
			names = append(names, m[1])
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	return names
}

func TestAcceptancePatternsMatchRealTests(t *testing.T) {
	root := filepath.Join("..", "..")
	script, err := os.ReadFile(filepath.Join(root, "scripts", "acceptance.sh"))
	if err != nil {
		t.Fatal(err)
	}
	matches := runLineRe.FindAllStringSubmatch(string(script), -1)
	if len(matches) < 4 {
		t.Fatalf("المحلل وجد %d أسطر فقط في acceptance.sh، والمتوقع 4 على الأقل", len(matches))
	}
	for _, m := range matches {
		pkg, pattern := m[1], m[2]
		names := testNamesUnder(t, root, pkg)
		if len(names) == 0 {
			t.Errorf("المسار %s لا يحوي أي اختبار", pkg)
			continue
		}
		for _, alt := range missingAlternatives(names, pattern) {
			t.Errorf("الفلتر %q في %s لا يطابق أي اختبار: البوابة ستمر دون اختبار", alt, pkg)
		}
	}
}

// missingAlternatives يعيد البدائل في الفلتر (المفصولة بـ|) التي لا يطابق اسمها أي اختبار.
// "." يعني كل الاختبارات، وتُقبل إن وُجد أي اختبار في المسار.
func missingAlternatives(names []string, pattern string) []string {
	var missing []string
	for _, alt := range strings.Split(pattern, "|") {
		if alt == "." {
			continue
		}
		found := false
		for _, n := range names {
			if strings.Contains(n, alt) {
				found = true
				break
			}
		}
		if !found {
			missing = append(missing, alt)
		}
	}
	return missing
}

// اختبار الاختبار: المحلل يكشف الفلتر الذي لا يطابق شيئاً، ويقبل الفلتر الصحيح.
func TestMissingAlternativesDetectsEmptyFilters(t *testing.T) {
	names := []string{"TestRenameAccount", "TestDeleteItemWithHistory"}
	if got := missingAlternatives(names, "Rename|DeleteItem"); len(got) != 0 {
		t.Fatalf("فلتر صحيح رُفض: %v", got)
	}
	got := missingAlternatives(names, "Rename|ZZZNeverMatches")
	if len(got) != 1 || got[0] != "ZZZNeverMatches" {
		t.Fatalf("الفلتر الفارغ يجب أن يُكشف: %v", got)
	}
	if got := missingAlternatives(names, "."); len(got) != 0 {
		t.Fatalf("الفلتر . يجب أن يُقبل دائماً: %v", got)
	}
}
