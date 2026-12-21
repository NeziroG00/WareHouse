import { useState } from "react";
import { Moon, Sun } from "lucide-react";
import { loadTheme, saveTheme } from "@/lib/theme";

/* تبديل سريع بين النهاري والليلي. يحفظ الاختيار نفسه الذي في الإعدادات. */
export function ThemeToggle() {
  const [dark, setDark] = useState(() => loadTheme() === "dark");
  const toggle = () => {
    const next = dark ? "light" : "dark";
    saveTheme(next);
    setDark(!dark);
  };
  const Icon = dark ? Sun : Moon;
  return (
    <button
      type="button"
      onClick={toggle}
      title={dark ? "الوضع النهاري" : "الوضع الليلي"}
      aria-label={dark ? "الوضع النهاري" : "الوضع الليلي"}
      className="mt-auto flex w-full items-center justify-center gap-2 rounded-md border px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
    >
      <Icon className="size-4" />
      {dark ? "النهاري" : "الليلي"}
    </button>
  );
}
