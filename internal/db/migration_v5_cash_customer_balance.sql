-- حقول الزبون والمبلغ الباقي على مصروفات الصندوق الاختيارية.
ALTER TABLE cash_expenses ADD COLUMN customer_name TEXT NOT NULL DEFAULT '';
ALTER TABLE cash_expenses ADD COLUMN customer_phone TEXT NOT NULL DEFAULT '';
ALTER TABLE cash_expenses ADD COLUMN remaining_minor INTEGER NOT NULL DEFAULT 0 CHECK (remaining_minor >= 0);
