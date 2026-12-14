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

/** نوع اللون لكل حركة: يبقى ثابتاً في الجلسة والذمم والنوافذ، فيسهل التمييز بين الأنواع. */
export type MovementTone = "debt" | "receipt" | "payout" | "owed" | "outside" | "correction" | "expense" | "other";

export function movementTone(kind: string, direction: string, drawerEffectMinor: number): MovementTone {
  const owedToCustomer = direction !== "customer_owes";
  if (kind === "expense") return "expense";
  if (kind === "correction") return "correction";
  if (kind === "increase") return owedToCustomer ? "owed" : "debt";
  if (kind === "decrease") {
    if (drawerEffectMinor < 0) return "payout";
    if (drawerEffectMinor > 0) return "receipt";
    return "outside";
  }
  return "other";
}

/** ألوان موحّدة: أزرق للدَين الجديد، أخضر للقبض، أحمر للخروج النقدي، كهرماني لما نحن مدينون به، برتقالي للمصروف. */
export const TONE_CLASS: Record<MovementTone, string> = {
  debt: "border-blue-200 bg-blue-50 text-blue-800",
  receipt: "border-emerald-200 bg-emerald-50 text-emerald-800",
  payout: "border-red-200 bg-red-50 text-red-700",
  owed: "border-amber-200 bg-amber-50 text-amber-800",
  outside: "border-slate-200 bg-slate-100 text-slate-700",
  correction: "border-violet-200 bg-violet-50 text-violet-800",
  expense: "border-orange-200 bg-orange-50 text-orange-800",
  other: "border-muted bg-muted/40 text-muted-foreground",
};

/** حافة ملونة بسيطة على شريط الاختيار، بنفس لون النوع. */
export const TONE_EDGE: Record<MovementTone, string> = {
  debt: "border-s-blue-500",
  receipt: "border-s-emerald-500",
  payout: "border-s-red-500",
  owed: "border-s-amber-500",
  outside: "border-s-slate-500",
  correction: "border-s-violet-500",
  expense: "border-s-orange-500",
  other: "border-s-muted-foreground",
};
