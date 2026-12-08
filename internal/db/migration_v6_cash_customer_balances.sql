-- دفتر أرصدة الزبائن في الصندوق، منفصل عن مصروفات الجلسة.
CREATE TABLE IF NOT EXISTS cash_customer_balances (
  id            INTEGER PRIMARY KEY,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '',
  remaining_minor INTEGER NOT NULL DEFAULT 0 CHECK (remaining_minor >= 0),
  updated_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_customer_balances_identity
  ON cash_customer_balances(customer_name, customer_phone);

CREATE TABLE IF NOT EXISTS cash_customer_balance_entries (
  id            INTEGER PRIMARY KEY,
  balance_id    INTEGER NOT NULL REFERENCES cash_customer_balances(id),
  expense_id    INTEGER REFERENCES cash_expenses(id),
  delta_minor   INTEGER NOT NULL,
  remaining_after_minor INTEGER NOT NULL CHECK (remaining_after_minor >= 0),
  reason        TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_cash_customer_balance_entries_balance
  ON cash_customer_balance_entries(balance_id, created_at);

CREATE TRIGGER IF NOT EXISTS trg_cash_customer_balances_no_delete BEFORE DELETE ON cash_customer_balances
BEGIN SELECT RAISE(ABORT, 'لا يمكن حذف سجل رصيد الزبون؛ استخدم التصحيح'); END;
CREATE TRIGGER IF NOT EXISTS trg_cash_customer_balance_entries_no_delete BEFORE DELETE ON cash_customer_balance_entries
BEGIN SELECT RAISE(ABORT, 'لا يمكن حذف حركة رصيد الزبون'); END;
