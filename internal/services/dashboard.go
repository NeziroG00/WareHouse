package services

import "warehouse-app/internal/db"

type DashboardDTO struct {
	Low             []ItemDTO     `json:"low"`  // عجز
	Near            []ItemDTO     `json:"near"` // قارب على النفاد
	ItemCount       int64         `json:"itemCount"`
	WarehouseCount  int64         `json:"warehouseCount"`
	DepartmentCount int64         `json:"departmentCount"`
	Recent          []MovementDTO `json:"recent"`
}

type DashboardService struct{ base }

func NewDashboardService(m *db.Manager) *DashboardService { return &DashboardService{base{m}} }

func (s *DashboardService) Get() (*DashboardDTO, error) {
	d := s.m.DB()
	out := &DashboardDTO{Low: []ItemDTO{}, Near: []ItemDTO{}}

	items, err := queryItems(d, "i.is_active = 1 AND w.is_active = 1")
	if err != nil {
		return nil, err
	}
	out.ItemCount = int64(len(items))
	for _, it := range items {
		switch it.Alert {
		case "low":
			out.Low = append(out.Low, it)
		case "near":
			out.Near = append(out.Near, it)
		}
	}
	if err := d.QueryRow(`SELECT count(*) FROM warehouses WHERE is_active = 1`).Scan(&out.WarehouseCount); err != nil {
		return nil, err
	}
	if err := d.QueryRow(`SELECT count(*) FROM departments WHERE is_active = 1`).Scan(&out.DepartmentCount); err != nil {
		return nil, err
	}
	page, err := listMovements(d, MovementFilter{Limit: 8})
	if err != nil {
		return nil, err
	}
	out.Recent = page.Rows
	return out, nil
}
