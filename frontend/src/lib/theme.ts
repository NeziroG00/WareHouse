export type ThemeMode = "light" | "dark" | "system";

const KEY = "warehouse-theme";

/* الافتراضي فاتح، كما كان البرنامج قبل الوضع الداكن. */
export function loadTheme(): ThemeMode {
  const v = localStorage.getItem(KEY);
  return v === "dark" || v === "system" ? v : "light";
}

export function applyTheme(mode: ThemeMode): void {
  const dark =
    mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("dark", dark);
}

export function saveTheme(mode: ThemeMode): void {
  localStorage.setItem(KEY, mode);
  applyTheme(mode);
}
