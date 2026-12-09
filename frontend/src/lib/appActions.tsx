import { createContext, useContext, type ReactNode } from "react";

export type PageKey =
  | "dashboard"
  | "items"
  | "movements"
  | "inventory"
  | "reports"
  | "lookups"
  | "template"
  | "settings"
  | "cashCurrent"
  | "cashDays"
  | "cashReports"
  | "cashCorrections"
  | "accountsCustomers"
  | "accountsLedger"
  | "accountsReports";

export interface AppActions {
  openMovement: () => void;
  openCashExpense: () => void;
  openCashClose: () => void;
  goTo: (page: PageKey) => void;
}

const AppActionsContext = createContext<AppActions | null>(null);

export function AppActionsProvider({
  value,
  children,
}: {
  value: AppActions;
  children: ReactNode;
}) {
  return (
    <AppActionsContext.Provider value={value}>
      {children}
    </AppActionsContext.Provider>
  );
}

export function useAppActions(): AppActions {
  const value = useContext(AppActionsContext);
  if (!value)
    throw new Error("useAppActions يجب استخدامه داخل AppActionsProvider");
  return value;
}
