-- سجل تغيير أسماء حسابات الذمم. سجل تدقيق: لا تعديل ولا حذف بعد التدوين.
CREATE TABLE cash_customer_renames (
  id             INTEGER PRIMARY KEY,
  balance_id     INTEGER NOT NULL REFERENCES cash_customer_balances(id),
  old_name       TEXT NOT NULL,
  new_name       TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX idx_cash_renames_balance ON cash_customer_renames(balance_id);

CREATE TRIGGER trg_cash_renames_no_update BEFORE UPDATE ON cash_customer_renames
BEGIN SELECT RAISE(ABORT, 'لا يمكن تعديل سجل التغيير بعد تدوينه'); END;

CREATE TRIGGER trg_cash_renames_no_delete BEFORE DELETE ON cash_customer_renames
BEGIN SELECT RAISE(ABORT, 'لا يمكن حذف سجل التغيير بعد تدوينه'); END;
