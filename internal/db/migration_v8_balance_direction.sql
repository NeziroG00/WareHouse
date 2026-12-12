-- v8: اتجاه الرصيد.
-- customer_owes: دَين على الزبون (يدفع لنا). owed_to_customer: باقي للزبون (نحن ندفع له).
-- الأرصدة القديمة تُعدّ باقي للزبون لأن التسليمات النقدية السابقة كانت كذلك.
ALTER TABLE cash_customer_balances ADD COLUMN direction TEXT NOT NULL DEFAULT 'owed_to_customer'
  CHECK (direction IN ('customer_owes', 'owed_to_customer'));
DROP INDEX IF EXISTS idx_cash_customer_balances_identity;
CREATE UNIQUE INDEX IF NOT EXISTS idx_cash_customer_balances_identity
  ON cash_customer_balances(customer_name, customer_phone, direction);
