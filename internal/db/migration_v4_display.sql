-- فصل تنسيقات العرض للمخزن والصندوق مع إبقاء جدول settings المشترك.
INSERT OR IGNORE INTO settings(key, value) VALUES
  ('stock_time_format', '24'),
  ('cash_date_display', 'gregorian'),
  ('cash_time_format', '24'),
  ('cash_minor_digits', '3');
