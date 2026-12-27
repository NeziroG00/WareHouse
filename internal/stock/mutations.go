package stock

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
)

var ErrAlreadyCorrected = errors.New("تم تصحيح هذه الحركة مسبقاً")

// ErrReturnNotCorrectable يمنع تصحيح الترجيع من القسم: الترجيع حركة نهائية لا تُعدَّل.
var ErrReturnNotCorrectable = errors.New("لا يمكن تصحيح الترجيع من القسم؛ الترجيع حركة نهائية")

func Audit(tx *sql.Tx, movementID int64, operation string, before, after any) error {
	bj, _ := json.Marshal(before)
	aj, _ := json.Marshal(after)
	_, err := tx.Exec(`INSERT INTO audit_log(movement_id,operation,before_json,after_json,created_at) VALUES(?,?,?,?,?)`, movementID, operation, string(bj), string(aj), Now())
	return err
}

func rebuildItem(tx *sql.Tx, itemID int64) error {
	if itemID == 0 {
		return nil
	}
	if _, err := tx.Exec(`UPDATE items SET balance=0, avg_cost_minor=0 WHERE id=?`, itemID); err != nil {
		return err
	}
	rows, err := tx.Query(`SELECT id,type,delta,unit_cost_minor FROM movements WHERE item_id=? AND type NOT IN ('direct_purchase','correction') ORDER BY id`, itemID)
	if err != nil {
		return err
	}
	type row struct {
		id          int64
		typ         string
		delta, cost int64
	}
	var rs []row
	for rows.Next() {
		var r row
		var cost sql.NullInt64
		if err := rows.Scan(&r.id, &r.typ, &r.delta, &cost); err != nil {
			rows.Close()
			return err
		}
		r.cost = cost.Int64
		rs = append(rs, r)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	balance, avg := int64(0), int64(0)
	for _, r := range rs {
		balance += r.delta
		if balance < 0 {
			return fmt.Errorf("الحذف أو التعديل جعل الرصيد سالباً عند حركة %d", r.id)
		}
		if r.typ == TypeIn && r.delta > 0 && r.cost > 0 {
			var err error
			avg, err = WeightedAverageUnitCost(balance-r.delta, avg, r.delta, r.cost)
			if err != nil {
				return err
			}
		}
		if _, err := tx.Exec(`UPDATE movements SET balance_after=? WHERE id=?`, balance, r.id); err != nil {
			return err
		}
	}
	correctionRows, err := tx.Query(`SELECT id,delta FROM movements WHERE item_id=? AND type='correction' ORDER BY id`, itemID)
	if err != nil {
		return err
	}
	for correctionRows.Next() {
		var id, delta int64
		if err := correctionRows.Scan(&id, &delta); err != nil {
			correctionRows.Close()
			return err
		}
		balance += delta
		if balance < 0 {
			correctionRows.Close()
			return fmt.Errorf("الحذف أو التعديل جعل الرصيد سالباً عند تصحيح %d", id)
		}
		if _, err := tx.Exec(`UPDATE movements SET balance_after=? WHERE id=?`, balance, id); err != nil {
			correctionRows.Close()
			return err
		}
	}
	correctionRows.Close()
	if _, err := tx.Exec(`UPDATE items SET balance=?,avg_cost_minor=? WHERE id=?`, balance, avg, itemID); err != nil {
		return err
	}
	return nil
}

func DeleteMovement(tx *sql.Tx, movementID int64) error {
	var transfer sql.NullString
	var err = tx.QueryRow(`SELECT transfer_id FROM movements WHERE id=?`, movementID).Scan(&transfer)
	if err != nil {
		return err
	}
	ids := []int64{}
	items := map[int64]bool{}
	if transfer.Valid && transfer.String != "" {
		rows, e := tx.Query(`SELECT id,item_id FROM movements WHERE transfer_id=?`, transfer.String)
		if e != nil {
			return e
		}
		for rows.Next() {
			var id int64
			var item sql.NullInt64
			if e := rows.Scan(&id, &item); e != nil {
				rows.Close()
				return e
			}
			ids = append(ids, id)
			if item.Valid {
				items[item.Int64] = true
			}
		}
		rows.Close()
	} else {
		ids = []int64{movementID}
		var item sql.NullInt64
		if e := tx.QueryRow(`SELECT item_id FROM movements WHERE id=?`, movementID).Scan(&item); e != nil {
			return e
		}
		if item.Valid {
			items[item.Int64] = true
		}
	}
	for _, id := range ids {
		var before string
		if e := tx.QueryRow(`SELECT json_object('id',id,'type',type,'delta',delta) FROM movements WHERE id=?`, id).Scan(&before); e != nil {
			return e
		}
		if e := Audit(tx, id, "delete", before, nil); e != nil {
			return e
		}
	}
	// عكس أثر كل حركة على رصيد القسم قبل حذفها: الصرف إلى قسم رفع رصيده، فيُنقص عند حذفه، والترجيع العكس
	for _, id := range ids {
		if e := reverseSection(tx, id); e != nil {
			return e
		}
	}
	for _, id := range ids {
		if _, e := tx.Exec(`DELETE FROM movements WHERE id=?`, id); e != nil {
			return e
		}
	}
	for item := range items {
		if e := rebuildItem(tx, item); e != nil {
			return e
		}
	}
	return nil
}

func CorrectMovement(tx *sql.Tx, movementID int64) error {
	var corrected int
	if err := tx.QueryRow(`SELECT count(*) FROM movements WHERE correction_id=? OR corrected_movement_id=?`, movementID, movementID).Scan(&corrected); err != nil {
		return err
	}
	if corrected > 0 {
		return ErrAlreadyCorrected
	}
	var sub string
	if err := tx.QueryRow(`SELECT COALESCE(sub_type, '') FROM movements WHERE id=?`, movementID).Scan(&sub); err != nil {
		return err
	}
	if sub == "return" {
		return ErrReturnNotCorrectable
	}
	var typ, transfer string
	var itemID, warehouseID, delta int64
	var dept sql.NullInt64
	var note string
	err := tx.QueryRow(`SELECT type,COALESCE(item_id,0),warehouse_id,delta,department_id,COALESCE(transfer_id,''),note FROM movements WHERE id=?`, movementID).Scan(&typ, &itemID, &warehouseID, &delta, &dept, &transfer, &note)
	if err != nil {
		return err
	}
	if typ == "transfer_out" || typ == "transfer_in" {
		rows, e := tx.Query(`SELECT id,item_id,warehouse_id,delta,department_id,note FROM movements WHERE transfer_id=?`, transfer)
		if e != nil {
			return e
		}
		for rows.Next() {
			var id int64
			var iid, wh, dl int64
			var dep sql.NullInt64
			var n string
			if e := rows.Scan(&id, &iid, &wh, &dl, &dep, &n); e != nil {
				rows.Close()
				return e
			}
			var inv int64
			if e := tx.QueryRow(`SELECT count(*) FROM movements WHERE correction_id=?`, id).Scan(&inv); e != nil {
				return e
			}
			if inv > 0 {
				rows.Close()
				return ErrAlreadyCorrected
			}
		}
		rows.Close()
		rows, e = tx.Query(`SELECT id,item_id,warehouse_id,delta,department_id,note FROM movements WHERE transfer_id=?`, transfer)
		if e != nil {
			return e
		}
		for rows.Next() {
			var id int64
			var iid, wh, dl int64
			var dep sql.NullInt64
			var n string
			if e := rows.Scan(&id, &iid, &wh, &dl, &dep, &n); e != nil {
				rows.Close()
				return e
			}
			inverse := -dl
			if _, e := tx.Exec(`INSERT INTO movements
				(user_id,item_id,warehouse_id,type,delta,balance_after,department_id,note,created_at,corrected_movement_id,correction_id)
				VALUES(1,?,?, 'correction', ?,0,?,?, ?,?,?)`,
				iid, wh, inverse, dep, n+" — تصحيح تحويل", Now(), id, movementID); e != nil {
				rows.Close()
				return e
			}
			// أثر صف التصحيح على القسم هو عكس قيمته (كما في أي حركة قسم)
			if e := applySectionChange(tx, dep, iid, -inverse); e != nil {
				rows.Close()
				return e
			}
		}
		rows.Close()
		return rebuildTransfer(tx, transfer)
	}
	inverse := -delta
	if _, err := tx.Exec(`INSERT INTO movements
		(user_id,item_id,warehouse_id,type,delta,balance_after,department_id,note,created_at,corrected_movement_id,correction_id)
		VALUES(1,?,?, 'correction', ?,0,?,?, ?,?,?)`,
		itemID, warehouseID, inverse, dept, note+" — تصحيح", Now(), movementID, movementID); err != nil {
		return err
	}
	// تصحيح صرف إلى قسم يعيد الكمية إلى رصيد القسم، لا يكتفي بإعادة المخزن
	if err := applySectionChange(tx, dept, itemID, -inverse); err != nil {
		return err
	}
	return rebuildItem(tx, itemID)
}

func rebuildTransfer(tx *sql.Tx, transfer string) error {
	rows, e := tx.Query(`SELECT DISTINCT item_id FROM movements WHERE transfer_id=?`, transfer)
	if e != nil {
		return e
	}
	ids := []int64{}
	for rows.Next() {
		var id int64
		if e := rows.Scan(&id); e != nil {
			rows.Close()
			return e
		}
		ids = append(ids, id)
	}
	rows.Close()
	for _, id := range ids {
		if e := rebuildItem(tx, id); e != nil {
			return e
		}
	}
	return nil
}
