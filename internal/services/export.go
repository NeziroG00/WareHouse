package services

import (
	"bytes"
	"encoding/base64"
	"encoding/csv"
	"errors"
	"os"
	"strconv"
	"strings"
	"time"

	"warehouse-app/internal/db"
)

// التصدير بصيغة CSV بترميز UTF-8 مع BOM، فيفتحه Excel بالعربية مباشرة.
// السطر الأول «sep=,» يجبر Excel على استخدام الفاصلة مهما كانت إعدادات الجهاز.

type ExportService struct{ base }

func NewExportService(m *db.Manager) *ExportService { return &ExportService{base{m}} }

var typeLabels = map[string]string{
	"in":           "توريد",
	"out":          "صرف",
	"transfer_out": "تحويل صادر",
	"transfer_in":  "تحويل وارد",
	"transfer":     "تحويل",
	"waste":        "تالف",
	"adjust":       "جرد",
}

var alertLabels = map[string]string{"low": "عجز", "near": "قارب على النفاد", "ok": "متوفر"}

// safe يمنع تفسير النص كمعادلة في Excel (حقن الصيغ).
func safe(s string) string {
	if s != "" && strings.IndexByte("=+-@\t\r", s[0]) >= 0 {
		return "'" + s
	}
	return s
}

func num(n int64) string { return strconv.FormatInt(n, 10) }

// localTime يحوّل وقت القاعدة (UTC) إلى توقيت الجهاز بصيغة ثابتة.
func localTime(iso string) string {
	t, err := time.Parse(time.RFC3339, iso)
	if err != nil {
		return iso
	}
	return t.Local().Format("2006-01-02 15:04")
}

type csvFile struct {
	f *os.File
	w *csv.Writer
}

func createCSV(dest string) (*csvFile, error) {
	f, err := os.Create(dest)
	if err != nil {
		return nil, errors.New("تعذّر إنشاء الملف في المكان المحدد")
	}
	if _, err := f.WriteString("\xEF\xBB\xBFsep=,\r\n"); err != nil {
		f.Close()
		return nil, err
	}
	w := csv.NewWriter(f)
	w.UseCRLF = true
	return &csvFile{f: f, w: w}, nil
}

func (c *csvFile) row(cells ...string) { _ = c.w.Write(cells) }

func (c *csvFile) close() error {
	c.w.Flush()
	if err := c.w.Error(); err != nil {
		c.f.Close()
		return err
	}
	return c.f.Close()
}

// pick يطلب مكان الحفظ. يعيد "" إذا ألغى المستخدم.
func pickCSV(title, name string) (string, error) {
	dest, err := pickSaveFile(title, name+"-"+time.Now().Format("2006-01-02")+".csv", "ملف Excel (*.csv)", "*.csv")
	if err != nil || dest == "" {
		return "", err
	}
	if !strings.HasSuffix(strings.ToLower(dest), ".csv") {
		dest += ".csv"
	}
	return dest, nil
}

const maxPNGBytes = 60 << 20

var pngMagic = []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}

func validPNG(b []byte) bool { return len(b) > len(pngMagic) && bytes.HasPrefix(b, pngMagic) }

// sanitizeFileName يزيل المحارف غير المسموحة في أسماء الملفات.
func sanitizeFileName(s string) string {
	r := strings.NewReplacer("/", "-", "\\", "-", ":", "-", "*", "", "?", "", "\"", "", "<", "", ">", "", "|", "-")
	s = strings.TrimSpace(r.Replace(s))
	if s == "" {
		return "تقرير"
	}
	if rs := []rune(s); len(rs) > 80 {
		s = string(rs[:80])
	}
	return s
}

// SavePNG يحفظ صورة PNG (base64) عبر نافذة «حفظ باسم». يعيد المسار أو "" عند الإلغاء.
func (s *ExportService) SavePNG(name, dataBase64 string) (string, error) {
	if len(dataBase64) > maxPNGBytes*4/3+16 {
		return "", errors.New("الصورة كبيرة جداً")
	}
	raw, err := base64.StdEncoding.DecodeString(dataBase64)
	if err != nil || !validPNG(raw) {
		return "", errors.New("بيانات الصورة غير صالحة")
	}
	dest, err := pickSaveFile("حفظ صورة التقرير", sanitizeFileName(name)+".png", "صورة PNG (*.png)", "*.png")
	if err != nil || dest == "" {
		return "", err
	}
	if !strings.HasSuffix(strings.ToLower(dest), ".png") {
		dest += ".png"
	}
	if err := os.WriteFile(dest, raw, 0o644); err != nil {
		return "", err
	}
	return dest, nil
}

// Movements يصدّر كل الحركات المطابقة للفلاتر (بلا حد للعدد). يعيد المسار أو "".
func (s *ExportService) Movements(f MovementFilter) (string, error) {
	dest, err := pickCSV("تصدير سجل الحركات", "سجل-الحركات")
	if err != nil || dest == "" {
		return "", err
	}
	f.Limit, f.Offset = ExportAll, 0
	page, err := listMovements(s.m.DB(), f)
	if err != nil {
		return "", err
	}
	c, err := createCSV(dest)
	if err != nil {
		return "", err
	}
	c.row("التاريخ", "الصنف", "المستودع", "النوع", "الاتجاه", "الكمية", "الكمية (وحدة الأساس)", "وحدة الأساس",
		"القسم", "المستودع المقابل", "الرصيد بعد الحركة", "ملاحظة")
	for _, m := range page.Rows {
		dir, abs := "زيادة", m.Delta
		if m.Delta < 0 {
			dir, abs = "نقصان", -m.Delta
		}
		c.row(localTime(m.CreatedAt), safe(m.ItemName), safe(m.WarehouseName), typeLabels[m.Type], dir, m.DeltaText,
			num(abs), safe(m.BaseUnit), safe(m.Department), safe(m.CounterpartWarehouse), m.BalanceAfterText, safe(m.Note))
	}
	if err := c.close(); err != nil {
		return "", err
	}
	return dest, nil
}

// Stock يصدّر أرصدة الأصناف الحالية (نشطة فقط). warehouseId = 0 لكل المستودعات.
func (s *ExportService) Stock(warehouseID int64) (string, error) {
	dest, err := pickCSV("تصدير الأرصدة", "الأرصدة")
	if err != nil || dest == "" {
		return "", err
	}
	where, args := "i.is_active = 1 AND w.is_active = 1", []any{}
	if warehouseID > 0 {
		where += " AND i.warehouse_id = ?"
		args = append(args, warehouseID)
	}
	items, err := queryItems(s.m.DB(), where, args...)
	if err != nil {
		return "", err
	}
	c, err := createCSV(dest)
	if err != nil {
		return "", err
	}
	c.row("المستودع", "الصنف", "الرصيد", "الرصيد (وحدة الأساس)", "وحدة الأساس", "الحد الأدنى (وحدة الأساس)", "الحالة")
	for _, i := range items {
		c.row(safe(i.WarehouseName), safe(i.Name), i.BalanceText, num(i.Balance), safe(i.BaseUnit), num(i.MinQty), alertLabels[i.Alert])
	}
	if err := c.close(); err != nil {
		return "", err
	}
	return dest, nil
}

// Report يصدّر تقرير الاستهلاك والتالف وعدد الحركات في ملف واحد.
func (s *ExportService) Report(f ReportFilter) (string, error) {
	dest, err := pickCSV("تصدير التقرير", "التقرير")
	if err != nil || dest == "" {
		return "", err
	}
	r, err := buildReport(s.m.DB(), f)
	if err != nil {
		return "", err
	}
	c, err := createCSV(dest)
	if err != nil {
		return "", err
	}
	c.row("الاستهلاك حسب القسم")
	c.row("القسم", "الصنف", "المستودع", "الكمية", "الكمية (وحدة الأساس)", "وحدة الأساس")
	for _, x := range r.Consumption {
		c.row(safe(x.Department), safe(x.ItemName), safe(x.WarehouseName), x.TotalText, num(x.Total), safe(x.BaseUnit))
	}
	c.row()
	c.row("التالف")
	c.row("الصنف", "المستودع", "الكمية", "الكمية (وحدة الأساس)", "وحدة الأساس")
	for _, x := range r.Waste {
		c.row(safe(x.ItemName), safe(x.WarehouseName), x.TotalText, num(x.Total), safe(x.BaseUnit))
	}
	c.row()
	c.row("عدد الحركات حسب النوع")
	c.row("النوع", "العدد")
	for _, t := range r.Counts {
		c.row(typeLabels[t.Type], num(t.Count))
	}
	if err := c.close(); err != nil {
		return "", err
	}
	return dest, nil
}
