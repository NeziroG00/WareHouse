-- v7: تسديدات الباقي النقدية تدخل حساب جلسة الصندوق.
-- كل حركة تسديد تُربط بالجلسة المفتوحة وتحمل أثرها على الدرج (سالب = خرج من الدرج).
-- الحركات القديمة تبقى بلا جلسة وبأثر صفر فلا يتغيّر أي إغلاق سابق.
ALTER TABLE cash_customer_balance_entries ADD COLUMN kind TEXT NOT NULL DEFAULT '';
ALTER TABLE cash_customer_balance_entries ADD COLUMN session_id INTEGER REFERENCES cash_sessions(id);
ALTER TABLE cash_customer_balance_entries ADD COLUMN drawer_effect_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE cash_customer_balance_entries ADD COLUMN corrects_entry_id INTEGER REFERENCES cash_customer_balance_entries(id);
CREATE INDEX IF NOT EXISTS idx_cash_balance_entries_session ON cash_customer_balance_entries(session_id);
CREATE INDEX IF NOT EXISTS idx_cash_balance_entries_corrects ON cash_customer_balance_entries(corrects_entry_id);

-- لقطة تسديدات الجلسة عند الإغلاق (للقراءة والمقارنة؛ الفرق الحالي يُحسب من الدفتر).
ALTER TABLE cash_closings ADD COLUMN payouts_minor INTEGER NOT NULL DEFAULT 0;
