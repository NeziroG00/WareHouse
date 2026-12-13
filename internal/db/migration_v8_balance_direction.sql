-- v8: فهرس هوية الحساب يشمل الاتجاه (دَين على الزبون / باقي للزبون).
-- عمود الاتجاه نفسه يُضاف في migrateV8 بعد فحص وجوده، لأن SQLite لا يدعم ADD COLUMN IF NOT EXISTS.
DROP INDEX IF EXISTS idx_cash_customer_balances_identity;
CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_customer_balances_identity
  ON cash_customer_balances(customer_name, customer_phone, direction);
