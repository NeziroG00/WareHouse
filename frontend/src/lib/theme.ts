export type ThemeMode = "light" | "dark" | "system" | "schedule";

/* وقت البداية والنهاية بصيغة HH:MM. إن بدأ الداكن بعد النهاية يمتد الوضع عبر منتصف الليل. */
export interface ThemeSchedule {
  from: string;
  to: string;
}

const KEY = "warehouse-theme";
const SCHEDULE_KEY = "warehouse-theme-schedule";
const DEFAULT_SCHEDULE: ThemeSchedule = { from: "19:00", to: "07:00" };

/* الافتراضي فاتح، كما كان البرنامج قبل الوضع الداكن. */
export function loadTheme(): ThemeMode {
  const v = localStorage.getItem(KEY);
  return v === "dark" || v === "system" || v === "schedule" ? v : "light";
}

export function loadSchedule(): ThemeSchedule {
  try {
    const raw = localStorage.getItem(SCHEDULE_KEY);
    if (!raw) return DEFAULT_SCHEDULE;
    const v = JSON.parse(raw) as Partial<ThemeSchedule>;
    return isTime(v.from) && isTime(v.to) ? { from: v.from, to: v.to } : DEFAULT_SCHEDULE;
  } catch {
    return DEFAULT_SCHEDULE;
  }
}

export function saveSchedule(s: ThemeSchedule): void {
  localStorage.setItem(SCHEDULE_KEY, JSON.stringify(s));
  window.dispatchEvent(new Event(THEME_CHANGED));
}

function isTime(v: unknown): v is string {
  return typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
}

function toMinutes(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

/* هل الوقت داخل فترة الداكن؟ تدعم الفترة التي تعبر منتصف الليل. */
export function isDarkAt(now: Date, s: ThemeSchedule): boolean {
  const from = toMinutes(s.from);
  const to = toMinutes(s.to);
  const cur = now.getHours() * 60 + now.getMinutes();
  if (from === to) return false;
  return from < to ? cur >= from && cur < to : cur >= from || cur < to;
}

let transitionTimer: number | undefined;

export function applyTheme(mode: ThemeMode): void {
  const dark =
    mode === "dark" ||
    (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches) ||
    (mode === "schedule" && isDarkAt(new Date(), loadSchedule()));
  const root = document.documentElement;
  // لا شيء يتغيّر: لا انتقال ولا عمل إضافي (وهذا يحدث عند كل فحص دوري)
  if (root.classList.contains("dark") === dark) return;
  // انتقال ناعم فقط عند التبديل الفعلي، ويُحترم إعداد تقليل الحركة في النظام
  if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    root.classList.add("theme-switching");
    window.clearTimeout(transitionTimer);
    transitionTimer = window.setTimeout(() => root.classList.remove("theme-switching"), 400);
  }
  root.classList.toggle("dark", dark);
}

const THEME_CHANGED = "warehouse-theme-changed";

export function saveTheme(mode: ThemeMode): void {
  localStorage.setItem(KEY, mode);
  applyTheme(mode);
  window.dispatchEvent(new Event(THEME_CHANGED));
}

/* أقرب لحظة قادمة لبداية الداكن أو نهايته (بالملّي ثانية)، مع هامش صغير بعد اللحظة نفسها. */
export function msToNextBoundary(s: ThemeSchedule, now: Date): number {
  const candidates: number[] = [];
  for (const t of [s.from, s.to]) {
    const [h, m] = t.split(":").map(Number);
    const at = new Date(now);
    at.setHours(h, m, 0, 0);
    if (at.getTime() <= now.getTime()) at.setDate(at.getDate() + 1);
    candidates.push(at.getTime() - now.getTime());
  }
  return Math.min(...candidates) + 250;
}

/* ينتقل الوضع عند موعده بالضبط، لا بعد تأخير المؤقت. يُعاد الفحص فوراً عند ظهور النافذة أو تغيير الإعداد،
   ومرة كل دقيقة احتياطاً. يعيد دالة الإيقاف. */
export function startThemeWatcher(): () => void {
  let timer: number | undefined;
  const tick = () => {
    const mode = loadTheme();
    if (mode === "schedule" || mode === "system") applyTheme(mode);
    window.clearTimeout(timer);
    if (mode === "schedule") {
      timer = window.setTimeout(tick, msToNextBoundary(loadSchedule(), new Date()));
    }
  };
  const onVisible = () => {
    if (!document.hidden) tick();
  };
  const safety = window.setInterval(tick, 60_000);
  window.addEventListener("visibilitychange", onVisible);
  window.addEventListener("focus", tick);
  window.addEventListener(THEME_CHANGED, tick);
  tick();
  return () => {
    window.clearTimeout(timer);
    window.clearInterval(safety);
    window.removeEventListener("visibilitychange", onVisible);
    window.removeEventListener("focus", tick);
    window.removeEventListener(THEME_CHANGED, tick);
  };
}
