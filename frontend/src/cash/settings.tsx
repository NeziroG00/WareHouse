import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type CashSettings } from "@/cash/api";

const DEFAULTS: CashSettings = {
  currencyLabel: "ريال",
  minorDigits: 3,
  dateDisplay: "gregorian",
  timeFormat: "24",
  sheetIncludesExpenses: false,
};

const Ctx = createContext<{ settings: CashSettings; reload: () => Promise<void> }>({
  settings: DEFAULTS,
  reload: async () => {},
});

export function CashSettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<CashSettings>(DEFAULTS);

  const reload = useCallback(async () => {
    try {
      setSettings(await api.settings.get());
    } catch {
      /* نبقى على القيم الافتراضية */
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return <Ctx.Provider value={{ settings, reload }}>{children}</Ctx.Provider>;
}

export function useCashSettings(): { settings: CashSettings; reload: () => Promise<void> } {
  return useContext(Ctx);
}
