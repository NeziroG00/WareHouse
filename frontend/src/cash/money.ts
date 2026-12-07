/** مبلغ بأصغر وحدة → نص بفواصل آلاف وعدد ثابت من الخانات العشرية (مثل 1250500). */
export function formatMoney(minor: number, digits: number): string {
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const p = 10 ** digits;
  const whole = Math.floor(abs / p);
  const frac = abs % p;
  if (digits === 0 || frac === 0) return neg ? `-${whole}` : String(whole);
  const fraction = String(frac).padStart(digits, "0").replace(/0+$/, "");
  const s = `${whole}.${fraction}`;
  return neg ? `-${s}` : s;
}

/** مبلغ بأصغر وحدة → نص لحقل إدخال دون فواصل آلاف أو أصفار زائدة. */
export function toInput(minor: number, digits: number): string {
  return formatMoney(minor, digits);
}
