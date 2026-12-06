import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useSettings } from "@/lib/settings";
import { api, type CashSettings, type DateMode } from "@/cash/api";

/** إعدادات الصندوق + إعداد عرض التاريخ المشترك مع المخزن، في كائن واحد. */
export interface CashSettingsView extends CashSettings {
  dateDisplay: DateMode;
}

const DEFAULTS: CashSettings = { currencyLabel: "د.ل", minorDigits: 3, sheetIncludesExpenses: false };

const Ctx = createContext<{ cash: CashSettings; reload: () => Promise<void> }>({
  cash: DEFAULTS,
  reload: async () => {},
});

export function CashSettingsProvider({ children }: { children: ReactNode }) {
  const [cash, setCash] = useState<CashSettings>(DEFAULTS);

  const reload = useCallback(async () => {
    try {
      setCash(await api.settings.get());
    } catch {
      /* نبقى على القيم الافتراضية */
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return <Ctx.Provider value={{ cash, reload }}>{children}</Ctx.Provider>;
}

/** يجب أن يكون داخل SettingsProvider (المخزن) و CashSettingsProvider معاً. */
export function useCashSettings(): { settings: CashSettingsView; reload: () => Promise<void> } {
  const { settings: shared } = useSettings();
  const { cash, reload } = useContext(Ctx);
  return { settings: { ...cash, dateDisplay: shared.dateDisplay }, reload };
}
