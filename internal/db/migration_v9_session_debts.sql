-- v9: فصل الدَين الداخلي للجلسة عن تسديدات الباقي في الإغلاق
ALTER TABLE cash_closings ADD COLUMN debts_minor INTEGER NOT NULL DEFAULT 0;
UPDATE cash_closings SET debts_minor = COALESCE((
  SELECT -SUM(e.drawer_effect_minor) FROM cash_customer_balance_entries e
  WHERE e.session_id = cash_closings.session_id
    AND COALESCE((SELECT o.kind FROM cash_customer_balance_entries o WHERE o.id = e.corrects_entry_id), e.kind) = 'increase'
), 0);
UPDATE cash_closings SET payouts_minor = payouts_minor - debts_minor WHERE debts_minor <> 0;
