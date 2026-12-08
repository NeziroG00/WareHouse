package cash

import (
	"encoding/csv"
	"errors"
	"os"
	"strconv"
	"strings"
	"time"

	"warehouse-app/internal/db"
	"warehouse-app/internal/money"
)

// التصدير بصيغة CSV بترميز UTF-8 مع BOM، فيفتحه Excel بالعربية مباشرة.
// السطر الأول «sep=,» يجبر Excel على استخدام الفاصلة مهما كانت إعدادات الجهاز.

type CashExportService struct{ base }

func NewCashExportService(m *db.Manager) *CashExportService { return &CashExportService{base{m}} }

// safe يمنع تفسير النص كمعادلة في Excel (حقن الصيغ).
func safe(s string) string {
	if s != "" && strings.IndexByte("=+-@\t\r", s[0]) >= 0 {
		return "'" + s
	}
	return s
}

func num(n int64) string { return strconv.FormatInt(n, 10) }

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

// pickCSV يطلب مكان الحفظ. يعيد "" إذا ألغى المستخدم.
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

var statusLabels = map[string]string{"shortage": "عجز", "surplus": "زيادة", "balanced": "مطابق"}

func sessionName(id int64, label string) string {
	if label != "" {
		return label
	}
	return "جلسة " + num(id)
}

// Report يصدّر تقرير الفترة (ملخص الأيام + المصروفات حسب الغرض + الفروقات) في ملف واحد.
func (s *CashExportService) Report(f ReportFilter) (string, error) {
	from, to, err := rangeBounds(f.From, f.To)
	if err != nil {
		return "", err
	}
	dest, err := pickCSV("تصدير تقرير الصندوق", "تقرير-الصندوق")
	if err != nil || dest == "" {
		return "", err
	}
	digits := s.digits()
	rep, err := buildReport(s.m.DB(), from, to)
	if err != nil {
		return "", err
	}
	m := func(v int64) string { return money.Format(v, digits) }
	c, err := createCSV(dest)
	if err != nil {
		return "", err
	}
	c.row("ملخص الأيام")
	c.row("التاريخ", "عدد الجلسات", "مصروفات الصندوق", "العجز", "الزيادة", "عدد التصحيحات")
	for _, d := range rep.Days {
		c.row(d.Date, num(int64(d.SessionCount)), m(d.ExpensesMinor), m(d.ShortageMinor), m(d.SurplusMinor), num(int64(d.CorrectionCount)))
	}
	c.row()
	c.row("المصروفات حسب الغرض")
	c.row("الغرض", "العدد", "الإجمالي")
	for _, p := range rep.Purposes {
		c.row(safe(p.Purpose), num(int64(p.Count)), m(p.TotalMinor))
	}
	c.row()
	c.row("فروقات الإغلاق")
	c.row("التاريخ", "الجلسة", "الفرق", "الحالة", "السبب", "ملاحظة")
	for _, d := range rep.Diffs {
		c.row(localDateTime(d.At), safe(sessionName(d.SessionID, d.Label)), m(d.DiffMinor), statusLabels[d.Status], safe(d.Reason), safe(d.Note))
	}
	if err := c.close(); err != nil {
		return "", err
	}
	return dest, nil
}

// Expenses يصدّر كل المصروفات في الفترة (مع حالة التصحيح والمبلغ الأصلي).
func (s *CashExportService) Expenses(f ReportFilter) (string, error) {
	from, to, err := rangeBounds(f.From, f.To)
	if err != nil {
		return "", err
	}
	dest, err := pickCSV("تصدير مصروفات الصندوق", "مصروفات-الصندوق")
	if err != nil || dest == "" {
		return "", err
	}
	digits := s.digits()
	sessions, err := loadSessions(s.m.DB(),
		`WHERE COALESCE(closed_at, opened_at) >= ? AND COALESCE(closed_at, opened_at) < ?`,
		`COALESCE(closed_at, opened_at) ASC, id ASC`, from, to)
	if err != nil {
		return "", err
	}
	c, err := createCSV(dest)
	if err != nil {
		return "", err
	}
	c.row("التاريخ والوقت", "الجلسة", "الغرض", "المبلغ", "اسم الزبون", "رقم الهاتف", "المبلغ الباقي", "الملاحظة", "الحالة", "المبلغ قبل التصحيح")
	for _, sess := range sessions {
		for _, e := range sess.Expenses {
			status, original := "", ""
			if e.Corrected {
				status = "مصحَّح"
				original = money.Format(e.OriginalAmountMinor, digits)
				if e.Voided {
					status = "ملغاة"
				}
			}
			c.row(localDateTime(e.CreatedAt), safe(sessionName(sess.ID, sess.Label)), safe(e.Purpose),
				money.Format(e.AmountMinor, digits), safe(e.CustomerName), safe(e.CustomerPhone),
				money.Format(e.RemainingMinor, digits), safe(e.Note), status, original)
		}
	}
	if err := c.close(); err != nil {
		return "", err
	}
	return dest, nil
}

// Corrections يصدّر سجل التصحيحات في الفترة.
func (s *CashExportService) Corrections(f ReportFilter) (string, error) {
	dest, err := pickCSV("تصدير سجل التصحيحات", "سجل-التصحيحات")
	if err != nil || dest == "" {
		return "", err
	}
	digits := s.digits()
	page, err := listCorrections(s.m.DB(), CorrectionFilter{From: f.From, To: f.To, Limit: exportAll})
	if err != nil {
		return "", err
	}
	m := func(v int64) string { return money.Format(v, digits) }
	c, err := createCSV(dest)
	if err != nil {
		return "", err
	}
	c.row("وقت التصحيح", "الجلسة", "النوع", "قبل", "بعد", "سبب التصحيح")
	for _, r := range page.Rows {
		kind, before, after := "مصروف", "", ""
		if r.Entity == "expense" {
			before = r.Before.Purpose + " — " + m(r.Before.AmountMinor)
			after = r.After.Purpose + " — " + m(r.After.AmountMinor)
		} else {
			kind = "إغلاق"
			before = "الكشف " + m(r.Before.PaperMinor) + " / الفعلي " + m(r.Before.CountedMinor) + " / الفرق " + m(r.Before.DiffMinor)
			after = "الكشف " + m(r.After.PaperMinor) + " / الفعلي " + m(r.After.CountedMinor) + " / الفرق " + m(r.After.DiffMinor)
		}
		c.row(localDateTime(r.CreatedAt), safe(sessionName(r.SessionID, r.SessionLabel)), kind, safe(before), safe(after), safe(r.Reason))
	}
	if err := c.close(); err != nil {
		return "", err
	}
	return dest, nil
}
