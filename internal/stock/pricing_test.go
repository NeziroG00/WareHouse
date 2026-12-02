package stock

import "testing"

func TestWeightedAverageUnitCost(t *testing.T) {
	got, err := WeightedAverageUnitCost(10, 100, 10, 300)
	if err != nil || got != 200 {
		t.Fatalf("got %d, %v", got, err)
	}
	got, err = WeightedAverageUnitCost(10, 100, 5, 400)
	if err != nil || got != 200 {
		t.Fatalf("got %d, %v", got, err)
	}
}

func TestDistributeInvoiceDiscountNoMinorUnitLoss(t *testing.T) {
	got, err := DistributeInvoiceDiscount([]int64{1, 1, 1}, 2)
	if err != nil {
		t.Fatal(err)
	}
	want := []int64{1, 1, 0}
	if len(got) != 3 {
		t.Fatal("bad length")
	}
	for i := range got {
		if got[i] != want[i] {
			t.Fatalf("line %d: got %d want %d", i, got[i], want[i])
		}
	}
}

func TestDiscountResult(t *testing.T) {
	got, discount, err := DiscountResult(10000, 500, 10000)
	if err != nil || got != 8500 || discount != 1500 {
		t.Fatalf("got net=%d discount=%d err=%v", got, discount, err)
	}
}
