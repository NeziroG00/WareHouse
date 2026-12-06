import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, type Settings } from "./api";

const DEFAULTS: Settings = { dateDisplay: "gregorian", timeFormat: "24", defaultWarnPercent: 20 };

const Ctx = createContext<{ settings: Settings; reload: () => Promise<void> }>({
  settings: DEFAULTS,
  reload: async () => {},
});

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);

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

export const useSettings = () => useContext(Ctx);
