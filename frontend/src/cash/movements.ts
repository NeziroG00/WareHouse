/** أسماء حركات الزبائن بالصياغة الموحّدة، لاستخدامها في الجلسة وفي الذمم معاً. */

export type BalanceDirection = "customer_owes" | "owed_to_customer";

/**
 * customer_owes: دَين على الزبون (يدفع لنا). owed_to_customer: باقي للزبون (نحن ندفع له).
 * drawerEffectMinor: موجب = دخل الدرج، سالب = خرج منه، صفر = لا علاقة بالدرج.
 */
export function movementLabel(kind: string, direction: string, drawerEffectMinor: number): string {
  const owedToCustomer = direction !== "customer_owes";
  if (kind === "correction") return "تصحيح";
  if (kind === "increase") return owedToCustomer ? "باقي جديد للزبون" : "دَين جديد على الزبون";
  if (kind === "decrease") {
    if (drawerEffectMinor < 0) return "تسليم باقي نقداً";
    if (drawerEffectMinor > 0) return "استلام تسديد نقداً";
    return owedToCustomer ? "تسوية خارج الدرج" : "تسديد خارج الدرج";
  }
  if (kind === "set") return "ضبط الرصيد";
  return "حركة";
}

export function directionLabel(direction: string): string {
  return direction === "customer_owes" ? "دَين على الزبون" : "باقي للزبون";
}
