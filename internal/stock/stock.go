// Package stock يحتوي منطق حركات المخزون والتنبيهات والتسعير. كل الدوال تعمل داخل معاملة (Transaction).
package stock

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"math"
	"time"

	"warehouse-app/internal/units"
)

// Q يشترك فيه *sql.DB و *sql.Tx.
type Q interface {
	Exec(query string, args ...any) (sql.Result, error)
	Query(query string, args ...any) (*sql.Rows, error)
	QueryRow(query string, args ...any) *sql.Row
}

const (
	TypeIn             = "in"
	TypeOut            = "out"
	TypeTransferOut    = "transfer_out"
	TypeTransferIn     = "transfer_in"
	TypeWaste          = "waste"
	TypeAdjust         = "adjust"
	TypeDirectPurchase = "direct_purchase"
	TypeCorrection     = "correction"

	DefaultUserID int64 = 1

	// مستويات التنبيه
	AlertOK   = "ok"
	AlertNear = "near"
	AlertLow  = "low"
)

var ErrNotFound = errors.New("العنصر غير موجود")

func nilIfZero(v int64) any {
	if v == 0 {
		return nil
	}
	return v
}
func nilIfZeroText(v string) any {
	if v == "" {
		return ""
	}
	return v
}

type Item struct {
	ID           int64
	WarehouseID  int64
	Name         string
	BaseUnit     string
	Balance      int64
	Active       bool
	AvgCostMinor int64
}

// Now بصيغة ISO-8601 UTC بدقة الثانية.
func Now() string { return time.Now().UTC().Format("2006-01-02T15:04:05Z") }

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

// DiscountResult يحسب الخصم الثابت أو النسبة بالأصغر وحدة من العملة.
func DiscountResult(preMinor, discountMinor int64, percentMilli int64) (int64, int64, error) {
	if preMinor < 0 || discountMinor < 0 || percentMilli < 0 || percentMilli > 100000 {
		return 0, 0, errors.New("قيمة الخصم غير صالحة")
	}
	pctDiscount := int64(0)
	if percentMilli > 0 {
		pctDiscount = (preMinor*percentMilli + 50000) / 100000
	}
	discount := discountMinor + pctDiscount
	if discount > preMinor {
		return 0, 0, errors.New("الخصم أكبر من قيمة السطر")
	}
	return preMinor - discount, discount, nil
}

// DistributeInvoiceDiscount يوزع خصم الفاتورة دون فقد أي وحدة من أصغر وحدة العملة.
func DistributeInvoiceDiscount(lineTotals []int64, invoiceDiscount int64) ([]int64, error) {
	if invoiceDiscount < 0 {
		return nil, errors.New("خصم الفاتورة غير صالح")
	}
	grand := int64(0)
	for _, v := range lineTotals {
		if v < 0 {
			return nil, errors.New("قيمة السطر غير صالحة")
		}
		grand += v
	}
	if invoiceDiscount > grand {
		return nil, errors.New("خصم الفاتورة أكبر من إجمالي الأسطر")
	}
	out := make([]int64, len(lineTotals))
	used := int64(0)
	remainders := make([]int64, len(lineTotals))
	for i, v := range lineTotals {
		if grand == 0 {
			out[i] = 0
			continue
		}
		quotient := v * invoiceDiscount / grand
		out[i] = quotient
		used += quotient
		remainders[i] = (v * invoiceDiscount) % grand
	}
	left := invoiceDiscount - used
	for left > 0 {
		best := -1
		for i := range lineTotals {
			if remainders[i] > 0 && (best < 0 || remainders[i] > remainders[best] || (remainders[i] == remainders[best] && i < best)) {
				best = i
			}
		}
		if best < 0 {
			break
		}
		out[best]++
		remainders[best] = 0
		left--
	}
	return out, nil
}

// WeightedAverageUnitCost يحسب التكلفة المرجحة بوحدة الأساس، ويستخدم التسوية لكل خطأ تقريب.
func WeightedAverageUnitCost(oldQty, oldCost, addedQty, addedUnitCost int64) (int64, error) {
	if oldQty < 0 || addedQty < 0 || oldCost < 0 || addedUnitCost < 0 {
		return 0, errors.New("قيم المتوسط المرجح غير صالحة")
	}
	totalQty := oldQty + addedQty
	if totalQty == 0 {
		return 0, nil
	}
	if (oldCost != 0 && oldQty > math.MaxInt64/oldCost) || (addedUnitCost != 0 && addedQty > math.MaxInt64/addedUnitCost) {
		return 0, fmt.Errorf("تجاوزت القيم حدود الحساب")
	}
	numer := oldQty*oldCost + addedQty*addedUnitCost
	return numer / totalQty, nil
}

func GetItem(q Q, id int64) (Item, error) {
	var it Item
	err := q.QueryRow(`SELECT id, warehouse_id, name, base_unit, balance, is_active, avg_cost_minor FROM items WHERE id = ?`, id).
		Scan(&it.ID, &it.WarehouseID, &it.Name, &it.BaseUnit, &it.Balance, &it.Active, &it.AvgCostMinor)
	if errors.Is(err, sql.ErrNoRows) {
		return it, errors.New("الصنف غير موجود")
	}
	return it, err
}

func LoadUnits(q Q, itemID int64) ([]units.Unit, error) {
	rows, err := q.Query(`SELECT id, name, factor FROM item_units WHERE item_id = ? ORDER BY factor DESC`, itemID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []units.Unit{}
	for rows.Next() {
		var u units.Unit
		if err := rows.Scan(&u.ID, &u.Name, &u.Factor); err != nil {
			return nil, err
		}
		out = append(out, u)
	}
	return out, rows.Err()
}

// FactorOf يعيد معامل الوحدة unitID بشرط أن تتبع الصنف itemID.
func FactorOf(q Q, itemID, unitID int64) (int64, error) {
	var f int64
	err := q.QueryRow(`SELECT factor FROM item_units WHERE id = ? AND item_id = ?`, unitID, itemID).Scan(&f)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, errors.New("وحدة القياس غير صالحة لهذا الصنف")
	}
	return f, err
}

// Entry حركة واحدة على صنف واحد.
type Entry struct {
	ItemID              int64
	Delta               int64 // موجب أو سالب بوحدة الأساس
	Type                string
	DepartmentID        int64 // 0 = لا يوجد
	TransferID          string
	Note                string
	UnitCostMinor       int64
	PreDiscountMinor    int64
	DiscountMinor       int64
	SupplierName        string
	FreeName            string
	InvoiceID           int64
	InvoiceNo           string
	PurchaseMode        string
	CorrectedMovementID int64
}

// Apply يعدّل رصيد الصنف ويسجّل الحركة. يرفض أي رصيد سالب.
// يعيد الرصيد الجديد.
func Apply(tx *sql.Tx, e Entry) (int64, error) {
	if e.Delta == 0 {
		return 0, errors.New("لا يوجد تغيير في الكمية")
	}
	it, err := GetItem(tx, e.ItemID)
	if err != nil {
		return 0, err
	}
	if !it.Active {
		return 0, fmt.Errorf("الصنف «%s» معطّل", it.Name)
	}
	newBal := it.Balance + e.Delta
	if newBal < 0 {
		us, err := LoadUnits(tx, it.ID)
		if err != nil {
			return 0, err
		}
		return 0, fmt.Errorf("الرصيد غير كافٍ في «%s»؛ المتوفر %s", it.Name, units.Format(it.Balance, us, it.BaseUnit))
	}
	if _, err := tx.Exec(`UPDATE items SET balance = ? WHERE id = ?`, newBal, it.ID); err != nil {
		return 0, err
	}
	var dept, trans any
	if e.DepartmentID > 0 {
		dept = e.DepartmentID
	}
	if e.TransferID != "" {
		trans = e.TransferID
	}
	if e.Type == TypeIn && e.UnitCostMinor > 0 {
		avg, err := WeightedAverageUnitCost(it.Balance, it.AvgCostMinor, e.Delta, e.UnitCostMinor)
		if err != nil {
			return 0, err
		}
		if _, err := tx.Exec(`UPDATE items SET avg_cost_minor = ? WHERE id = ?`, avg, it.ID); err != nil {
			return 0, err
		}
	}
	if (e.Type == TypeOut || e.Type == TypeWaste) && it.AvgCostMinor > 0 {
		e.UnitCostMinor = it.AvgCostMinor
	}
	var unitCost, preDiscount, discount any
	if e.UnitCostMinor > 0 || e.PreDiscountMinor > 0 || e.DiscountMinor > 0 {
		unitCost, preDiscount, discount = e.UnitCostMinor, e.PreDiscountMinor, e.DiscountMinor
	}
	_, err = tx.Exec(`INSERT INTO movements
		(user_id, item_id, warehouse_id, type, delta, balance_after, department_id, transfer_id, note, created_at,
		 unit_cost_minor, pre_discount_minor, discount_minor, supplier_name, free_name, invoice_id, invoice_no, purchase_mode, corrected_movement_id)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		DefaultUserID, it.ID, it.WarehouseID, e.Type, e.Delta, newBal, dept, trans, e.Note, Now(),
		unitCost, preDiscount, discount, e.SupplierName, e.FreeName, nilIfZero(e.InvoiceID), nilIfZeroText(e.InvoiceNo), e.PurchaseMode, nilIfZero(e.CorrectedMovementID))
	if err != nil {
		return 0, err
	}
	return newBal, nil
}

// RequireActive يتأكد أن السجل (مستودع/قسم) موجود ونشط.
func RequireActive(q Q, table string, id int64, label string) error {
	if table != "warehouses" && table != "departments" {
		return errors.New("جدول غير مسموح")
	}
	var active bool
	err := q.QueryRow(`SELECT is_active FROM `+table+` WHERE id = ?`, id).Scan(&active)
	if errors.Is(err, sql.ErrNoRows) {
		return fmt.Errorf("%s غير موجود", label)
	}
	if err != nil {
		return err
	}
	if !active {
		return fmt.Errorf("%s معطّل", label)
	}
	return nil
}

func newTransferID() string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// ensureTarget يعيد الصنف المقابل في المستودع الهدف وينشئه (برصيد صفر) إن لم يوجد.
func ensureTarget(tx *sql.Tx, src Item, toWarehouse int64) (int64, error) {
	var id int64
	var base string
	var active bool
	err := tx.QueryRow(`SELECT id, base_unit, is_active FROM items WHERE warehouse_id = ? AND name = ?`,
		toWarehouse, src.Name).Scan(&id, &base, &active)
	switch {
	case err == nil:
		if base != src.BaseUnit {
			return 0, fmt.Errorf("«%s» موجود في المستودع الهدف بوحدة أساس مختلفة (%s)", src.Name, base)
		}
		if !active {
			return 0, fmt.Errorf("«%s» معطّل في المستودع الهدف", src.Name)
		}
		return id, nil
	case errors.Is(err, sql.ErrNoRows):
		res, err := tx.Exec(`INSERT INTO items (warehouse_id, name, base_unit, balance, min_qty, warn_percent)
			SELECT ?, name, base_unit, 0, 0, warn_percent FROM items WHERE id = ?`, toWarehouse, src.ID)
		if err != nil {
			return 0, err
		}
		id, err = res.LastInsertId()
		if err != nil {
			return 0, err
		}
		_, err = tx.Exec(`INSERT INTO item_units (item_id, name, factor)
			SELECT ?, name, factor FROM item_units WHERE item_id = ?`, id, src.ID)
		return id, err
	default:
		return 0, err
	}
}

// Transfer ينقل qty (بوحدة الأساس) من الصنف إلى مستودع آخر.
// يعيد رصيد الصنف المصدر بعد التحويل.
func Transfer(tx *sql.Tx, itemID, toWarehouse, qty int64, note string) (int64, error) {
	src, err := GetItem(tx, itemID)
	if err != nil {
		return 0, err
	}
	if src.WarehouseID == toWarehouse {
		return 0, errors.New("المستودع الهدف هو نفسه المستودع المصدر")
	}
	if err := RequireActive(tx, "warehouses", toWarehouse, "المستودع الهدف"); err != nil {
		return 0, err
	}
	targetID, err := ensureTarget(tx, src, toWarehouse)
	if err != nil {
		return 0, err
	}
	tid := newTransferID()
	bal, err := Apply(tx, Entry{ItemID: src.ID, Delta: -qty, Type: TypeTransferOut, TransferID: tid, Note: note})
	if err != nil {
		return 0, err
	}
	if _, err := Apply(tx, Entry{ItemID: targetID, Delta: qty, Type: TypeTransferIn, TransferID: tid, Note: note}); err != nil {
		return 0, err
	}
	return bal, nil
}
