package cash

import (
	"encoding/csv"
	"errors"
	"os"
	"sort"
	"strconv"
	"strings"
	"time"

	"warehouse-app/internal/db"
	"warehouse-app/internal/money"
)

// ---------- التقارير ----------

type CashReportService struct{ base }

func NewCashReportService(m *db.Manager) *CashReportService { return &CashReportService{base{m}} }

type ReportFilter struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type PurposeRow struct {
	Purpose    string `json:"purpose"`
	Count      int    `json:"count"`
	TotalMinor int64  `json:"totalMinor"`
}

type DiffRow struct {
	SessionID int64  `json:"sessionId"`
	At        string `json:"at"`
	Label     string `json:"label"`
	DiffMinor int64  `json:"diffMinor"`
	Status    string `json:"status"` // shortage | surplus
	Reason    string `json:"reason"`
	Note      string `json:"note"`
}

type ReportTotals struct {
	Sessions      int   `json:"sessions"`
	ExpensesMinor int64 `json:"expensesMinor"`
	ShortageMinor int64 `json:"shortageMinor"`
	SurplusMinor  int64 `json:"surplusMinor"`
	Corrections   int   `json:"corrections"`
}

type ReportDTO struct {
	Totals   ReportTotals `json:"totals"`
	Days     []DaySummary `json:"days"`
	Purposes []PurposeRow `json:"purposes"`
	Diffs    []DiffRow    `json:"diffs"`
}

func buildReport(q Q, from, to string) (*ReportDTO, error) {
	aggs, err := loadAggs(q, from, to)
	if err != nil {
		return nil, err
	}
	rep := &ReportDTO{Days: summarizeDays(aggs), Purposes: []PurposeRow{}, Diffs: []DiffRow{}}
	for _, a := range aggs {
		rep.Totals.Sessions++
		rep.Totals.ExpensesMinor += a.expTotal
		rep.Totals.Corrections += a.corrCount
		if !a.hasClosing || a.diff == 0 {
			continue
		}
		st := "surplus"
		if a.diff < 0 {
			st = "shortage"
			rep.Totals.ShortageMinor += -a.diff
		} else {
			rep.Totals.SurplusMinor += a.diff
		}
		rep.Diffs = append(rep.Diffs, DiffRow{
			SessionID: a.id, At: a.at, Label: a.label, DiffMinor: a.diff, Status: st, Reason: a.reason, Note: a.note,
		})
	}

	rows, err := q.Query(`SELECT e.purpose, COUNT(*), SUM(e.amount_minor)
		FROM cash_expenses e JOIN cash_sessions s ON s.id = e.session_id
		WHERE COALESCE(s.closed_at, s.opened_at) >= ? AND COALESCE(s.closed_at, s.opened_at) < ? AND e.amount_minor > 0
		GROUP BY e.purpose`, from, to)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var p PurposeRow
		if err := rows.Scan(&p.Purpose, &p.Count, &p.TotalMinor); err != nil {
			return nil, err
		}
		rep.Purposes = append(rep.Purposes, p)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	sort.Slice(rep.Purposes, func(i, j int) bool { return rep.Purposes[i].TotalMinor > rep.Purposes[j].TotalMinor })
	return rep, nil
}

// Get يبني تقرير فترة: ملخص الأيام، والمصروفات حسب الغرض، وفروقات الإغلاق.
func (s *CashReportService) Get(f ReportFilter) (*ReportDTO, error) {
	from, to, err := rangeBounds(f.From, f.To)
	if err != nil {
		return nil, err
	}
	return buildReport(s.m.DB(), from, to)
}

// ---------- التصدير CSV ----------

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
		rows := []exportRow{}
		for _, e := range sess.Expenses {
			status, original := "", ""
			if e.Corrected {
				status = "مصحَّح"
				original = money.Format(e.OriginalAmountMinor, digits)
				if e.Voided {
					status = "ملغاة"
				}
			}
			rows = append(rows, exportRow{e.CreatedAt, []string{localDateTime(e.CreatedAt), safe(sessionName(sess.ID, sess.Label)), safe(e.Purpose),
				money.Format(e.AmountMinor, digits), safe(e.CustomerName), safe(e.CustomerPhone),
				money.Format(e.RemainingMinor, digits), safe(e.Note), status, original}})
		}
		// حركات الزبائن في الجلسة: دَين، وتسليم، واستلام تسديد، وتسويات (التصحيحات تظهر على الأصل)
		for _, p := range sess.Payouts {
			if p.Kind == "correction" {
				continue
			}
			amount := p.PaidMinor
			for _, x := range sess.Payouts {
				if x.Kind == "correction" && x.CorrectsEntryID == p.EntryID {
					if p.Kind == "increase" {
						amount += x.DeltaMinor
					} else {
						amount -= x.DeltaMinor
					}
				}
			}
			status, original := "", ""
			if p.Corrected {
				status = "مصحَّح"
				original = money.Format(p.PaidMinor, digits)
			}
			rows = append(rows, exportRow{p.CreatedAt, []string{localDateTime(p.CreatedAt), safe(sessionName(sess.ID, sess.Label)), safe(movementText(p)),
				money.Format(amount, digits), safe(p.CustomerName), safe(p.CustomerPhone),
				money.Format(p.RemainingAfterMinor, digits), safe(p.Reason), status, original}})
		}
		sort.SliceStable(rows, func(i, j int) bool { return rows[i].at < rows[j].at })
		for _, r := range rows {
			c.row(r.cells...)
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

// ---------- الإعدادات ----------

// إعدادات الصندوق (جدول settings المشترك بمفاتيح تبدأ بـ cash_).
type CashSettingsDTO struct {
	CurrencyLabel         string `json:"currencyLabel"`         // مثل: د.ل
	MinorDigits           int64  `json:"minorDigits"`           // إعداد خاص بالصندوق
	DateDisplay           string `json:"dateDisplay"`           // gregorian | hijri | both
	TimeFormat            string `json:"timeFormat"`            // 24 | 12
	SheetIncludesExpenses bool   `json:"sheetIncludesExpenses"` // هل الكشف الورقي يشمل خصم مصروفات الصندوق؟
}

type CashSettingsService struct{ base }

func NewCashSettingsService(m *db.Manager) *CashSettingsService { return &CashSettingsService{base{m}} }

func (s *CashSettingsService) Get() (*CashSettingsDTO, error) {
	d := s.m.DB()
	dateDisplay := readSetting(d, "cash_date_display", "gregorian")
	if dateDisplay != "gregorian" && dateDisplay != "hijri" && dateDisplay != "both" {
		dateDisplay = "gregorian"
	}
	timeFormat := readSetting(d, "cash_time_format", "24")
	if timeFormat != "12" && timeFormat != "24" {
		timeFormat = "24"
	}
	minorDigits, err := strconv.Atoi(readSetting(d, "cash_minor_digits", "3"))
	if err != nil || minorDigits < 0 || minorDigits > 4 {
		minorDigits = 3
	}
	return &CashSettingsDTO{
		CurrencyLabel:         readSetting(d, "cash_currency_label", "د.ل"),
		MinorDigits:           int64(minorDigits),
		DateDisplay:           dateDisplay,
		TimeFormat:            timeFormat,
		SheetIncludesExpenses: readSheetIncludes(d),
	}, nil
}

func upsertSetting(q Q, key, value string) error {
	_, err := q.Exec(`INSERT INTO settings(key, value) VALUES (?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, key, value)
	return err
}

func (s *CashSettingsService) Save(in CashSettingsDTO) error {
	label, err := cleanText(in.CurrencyLabel, "رمز العملة", 12, true)
	if err != nil {
		return errors.New(err.Error())
	}
	if in.MinorDigits < 0 || in.MinorDigits > 4 {
		return errors.New("عدد الخانات العشرية يجب أن يكون بين 0 و 4")
	}
	if in.DateDisplay != "gregorian" && in.DateDisplay != "hijri" && in.DateDisplay != "both" {
		return errors.New("خيار عرض تاريخ الصندوق غير صالح")
	}
	if in.TimeFormat != "12" && in.TimeFormat != "24" {
		return errors.New("تنسيق ساعة الصندوق غير صالح")
	}
	tx, err := s.m.DB().Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	inc := "0"
	if in.SheetIncludesExpenses {
		inc = "1"
	}
	for k, v := range map[string]string{
		"cash_currency_label":          label,
		"cash_sheet_includes_expenses": inc,
		"cash_date_display":            in.DateDisplay,
		"cash_time_format":             in.TimeFormat,
		"cash_minor_digits":            strconv.FormatInt(in.MinorDigits, 10),
	} {
		if err := upsertSetting(tx, k, v); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// exportRow سطر في تصدير الصندوق، مع وقته للترتيب الزمني بين المصروفات وحركات الزبائن.
type exportRow struct {
	at    string
	cells []string
}

// movementText يسمّي حركة الزبون في التصدير بنفس صياغة الشاشة.
func movementText(p PayoutDTO) string {
	owed := p.Direction != "customer_owes"
	switch {
	case p.Kind == "increase" && owed:
		return "باقي جديد للزبون"
	case p.Kind == "increase":
		return "دَين جديد على الزبون"
	case p.Kind == "decrease" && p.DrawerEffectMinor < 0:
		return "تسليم باقي نقداً"
	case p.Kind == "decrease" && p.DrawerEffectMinor > 0:
		return "استلام تسديد نقداً"
	case p.Kind == "decrease" && owed:
		return "تسوية خارج الدرج"
	case p.Kind == "decrease":
		return "تسديد خارج الدرج"
	}
	return "حركة"
}
