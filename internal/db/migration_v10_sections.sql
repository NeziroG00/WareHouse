-- v10: الأقسام القابلة للترجيع.
-- items.returnable: هل يُسمح بترجيع هذا الصنف من الأقسام (لكل صنف إعداده).
ALTER TABLE items ADD COLUMN returnable INTEGER NOT NULL DEFAULT 1 CHECK (returnable IN (0,1));

-- طريقة كل قسم: return = يُسمح بالترجيع يدوياً، auto = ترحيل تلقائي عند الوقت، none = استهلاك مباشر.
CREATE TABLE IF NOT EXISTS section_settings (
  department_id INTEGER PRIMARY KEY REFERENCES departments(id),
  mode          TEXT NOT NULL DEFAULT 'none' CHECK (mode IN ('return','auto','none'))
);

-- الرصيد المتبقي عند كل قسم لكل صنف، بالوحدة الأساسية للصنف.
CREATE TABLE IF NOT EXISTS section_stock (
  department_id INTEGER NOT NULL REFERENCES departments(id),
  item_id       INTEGER NOT NULL REFERENCES items(id),
  qty           INTEGER NOT NULL DEFAULT 0 CHECK (qty >= 0),
  PRIMARY KEY (department_id, item_id)
);

-- سجل الترحيلات التلقائية: مرة واحدة لكل قسم وصنف في اليوم.
CREATE TABLE IF NOT EXISTS section_postings (
  id            INTEGER PRIMARY KEY,
  department_id INTEGER NOT NULL REFERENCES departments(id),
  item_id       INTEGER NOT NULL REFERENCES items(id),
  post_date     TEXT NOT NULL,
  qty           INTEGER NOT NULL CHECK (qty > 0),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (department_id, item_id, post_date)
);

-- وقت الترحيل التلقائي الشامل لكل الأصناف (افتراضياً 11:30 مساءً).
INSERT OR IGNORE INTO settings(key, value) VALUES ('section_post_time', '23:30');
