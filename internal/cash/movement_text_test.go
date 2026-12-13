package cash

import "testing"

// يتحقق من أن تسمية حركة الزبون في التصدير تطابق الشاشة في كل حالة.
func TestMovementTextMatchesScreen(t *testing.T) {
	cases := []struct {
		name string
		p    PayoutDTO
		want string
	}{
		{"دَين جديد", PayoutDTO{Kind: "increase", Direction: "customer_owes"}, "دَين جديد على الزبون"},
		{"باقي جديد", PayoutDTO{Kind: "increase", Direction: "owed_to_customer"}, "باقي جديد للزبون"},
		{"تسليم نقداً", PayoutDTO{Kind: "decrease", Direction: "owed_to_customer", DrawerEffectMinor: -1000}, "تسليم باقي نقداً"},
		{"استلام تسديد", PayoutDTO{Kind: "decrease", Direction: "customer_owes", DrawerEffectMinor: 1000}, "استلام تسديد نقداً"},
		{"تسوية خارج الدرج", PayoutDTO{Kind: "decrease", Direction: "owed_to_customer"}, "تسوية خارج الدرج"},
		{"تسديد خارج الدرج", PayoutDTO{Kind: "decrease", Direction: "customer_owes"}, "تسديد خارج الدرج"},
	}
	for _, c := range cases {
		if got := movementText(c.p); got != c.want {
			t.Errorf("%s: كان %q والمتوقع %q", c.name, got, c.want)
		}
	}
}
