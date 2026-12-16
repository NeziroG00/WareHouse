package services

import (
	"encoding/base64"
	"fmt"

	"warehouse-app/internal/thermal"
)

// ThermalService يرسل فواتير الطابعة الحرارية (ESC/POS) مباشرة إلى الطابعة.
type ThermalService struct{}

func NewThermalService() *ThermalService { return &ThermalService{} }

// Print يستقبل عنوان الطابعة وبيانات ESC/POS مشفّرة بـ base64.
func (s *ThermalService) Print(target string, dataB64 string) error {
	t, err := thermal.ParseTarget(target)
	if err != nil {
		return err
	}
	data, err := base64.StdEncoding.DecodeString(dataB64)
	if err != nil {
		return fmt.Errorf("بيانات الفاتورة غير صالحة: %w", err)
	}
	return thermal.Send(t, data)
}
