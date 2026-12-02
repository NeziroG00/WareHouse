package stock

import (
	"errors"
	"fmt"
	"math"
)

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
