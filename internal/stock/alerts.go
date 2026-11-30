package stock

// مستويات التنبيه
const (
	AlertOK   = "ok"
	AlertNear = "near"
	AlertLow  = "low"
)

// AlertLevel يحدد حالة الصنف:
//   - low:  الرصيد ≤ الحد الأدنى (عجز)
//   - near: الرصيد ≤ الحد الأدنى × (1 + النسبة/100) (قارب على النفاد)
//
// الأصناف ذات الحد الأدنى 0 لا تُنبَّه.
func AlertLevel(balance, min, warnPercent int64) string {
	if min <= 0 {
		return AlertOK
	}
	if balance <= min {
		return AlertLow
	}
	if warnPercent > 0 && balance*100 <= min*(100+warnPercent) {
		return AlertNear
	}
	return AlertOK
}
