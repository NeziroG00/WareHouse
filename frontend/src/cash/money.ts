/** مبلغ بأصغر وحدة → نص بفواصل آلاف وعدد ثابت من الخانات العشرية (مثل 1,250.500). */
export function formatMoney(minor: number, digits: number): string {
  const neg = minor < 0;
  const abs = Math.abs(minor);
  const p = 10 ** digits;
  const whole = Math.floor(abs / p);
  const frac = abs % p;
  const w = whole.toLocaleString("en-US");
  const s = digits > 0 ? `${w}.${String(frac).padStart(digits, "0")}` : w;
  return neg ? `-${s}` : s;
}

/** مبلغ بأصغر وحدة → نص لحقل إدخال (بلا فواصل آلاف، وبلا أصفار زائدة). */
export function toInput(minor: number, digits: number): string {
  const s = formatMoney(minor, digits).replace(/,/g, "");
  if (digits === 0) return s;
  return s.replace(/\.?0+$/, "");
}
