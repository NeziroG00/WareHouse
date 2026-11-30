package services

import (
	"errors"
	"fmt"
	"strings"

	"warehouse-app/internal/db"
	"warehouse-app/internal/stock"
	"warehouse-app/internal/units"
)

type CountLine struct {
	ItemID int64  `json:"itemId"`
	Qty    string `json:"qty"` // الكمية الفعلية؛ فارغة = لم يتغير شيء (تُتجاهل)
	UnitID int64  `json:"unitId"`
}

type CountInput struct {
	WarehouseID int64       `json:"warehouseId"`
	Note        string      `json:"note"`
	Lines       []CountLine `json:"lines"`
}

type CountResult struct {
	Adjusted  int `json:"adjusted"`  // أصناف سُجّلت لها تسوية
	Unchanged int `json:"unchanged"` // أصناف أُدخلت كميتها وطابقت الرصيد
}

type InventoryService struct{ base }

func NewInventoryService(m *db.Manager) *InventoryService { return &InventoryService{base{m}} }

// Apply يسجّل تسوية جرد للأصناف التي تغيّرت كميتها فقط، في معاملة واحدة.
func (s *InventoryService) Apply(in CountInput) (*CountResult, error) {
	tx, err := s.m.DB().Begin()
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()

	note := strings.TrimSpace(in.Note)
	if note == "" {
		note = "تسوية جرد"
	}
	res := &CountResult{}
	for _, l := range in.Lines {
		if strings.TrimSpace(l.Qty) == "" {
			continue
		}
		it, err := stock.GetItem(tx, l.ItemID)
		if err != nil {
			return nil, err
		}
		if it.WarehouseID != in.WarehouseID {
			return nil, fmt.Errorf("الصنف «%s» لا يتبع المستودع المحدد", it.Name)
		}
		factor, err := stock.FactorOf(tx, it.ID, l.UnitID)
		if err != nil {
			return nil, err
		}
		actual, err := units.ToBase(l.Qty, factor, true)
		if err != nil {
			return nil, fmt.Errorf("«%s»: %w", it.Name, err)
		}
		diff := actual - it.Balance
		if diff == 0 {
			res.Unchanged++
			continue
		}
		if _, err := stock.Apply(tx, stock.Entry{ItemID: it.ID, Delta: diff, Type: stock.TypeAdjust, Note: note}); err != nil {
			return nil, err
		}
		res.Adjusted++
	}
	if res.Adjusted+res.Unchanged == 0 {
		return nil, errors.New("لم تُدخل أي كمية فعلية")
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return res, nil
}
