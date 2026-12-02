-- المخطط الإصدار 2: التسعير والخصومات والفواتير والتصحيح والتدقيق.

ALTER TABLE items ADD COLUMN avg_cost_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE items ADD COLUMN retail_price_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE items ADD COLUMN wholesale_price_minor INTEGER NOT NULL DEFAULT 0;
ALTER TABLE items ADD COLUMN wholesale_qty INTEGER NOT NULL DEFAULT 0;

ALTER TABLE movements RENAME TO movements_v1;
CREATE TABLE movements (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL DEFAULT 1 REFERENCES users(id),
  item_id INTEGER REFERENCES items(id),
  warehouse_id INTEGER REFERENCES warehouses(id),
  type TEXT NOT NULL CHECK (type IN ('in','out','transfer_out','transfer_in','waste','adjust','direct_purchase','correction')),
  delta INTEGER NOT NULL CHECK (delta <> 0),
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  department_id INTEGER REFERENCES departments(id),
  transfer_id TEXT,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  unit_cost_minor INTEGER,
  pre_discount_minor INTEGER,
  discount_minor INTEGER,
  discount_percent_milli INTEGER NOT NULL DEFAULT 0,
  supplier_name TEXT NOT NULL DEFAULT '',
  free_name TEXT NOT NULL DEFAULT '',
  invoice_no TEXT NOT NULL DEFAULT '',
  invoice_id INTEGER,
  corrected_movement_id INTEGER,
  correction_id INTEGER,
  purchase_mode TEXT NOT NULL DEFAULT ''
);
INSERT INTO movements
  (id,user_id,item_id,warehouse_id,type,delta,balance_after,department_id,transfer_id,note,created_at)
SELECT id,user_id,item_id,warehouse_id,type,delta,balance_after,department_id,transfer_id,note,created_at
FROM movements_v1;
DROP TABLE movements_v1;
CREATE INDEX idx_mov_item ON movements(item_id);
CREATE INDEX idx_mov_date ON movements(created_at);
CREATE INDEX idx_mov_wh ON movements(warehouse_id, created_at);
CREATE INDEX idx_mov_dept ON movements(department_id, created_at);
CREATE INDEX idx_mov_tr ON movements(transfer_id);

CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY,
  invoice_no TEXT NOT NULL DEFAULT '',
  supplier_name TEXT NOT NULL DEFAULT '',
  invoice_date TEXT,
  invoice_discount_minor INTEGER NOT NULL DEFAULT 0,
  invoice_discount_percent_milli INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_invoices_date ON invoices(invoice_date);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  movement_id INTEGER,
  operation TEXT NOT NULL CHECK (operation IN ('delete','update','correction')),
  before_json TEXT NOT NULL,
  after_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_movement ON audit_log(movement_id);
CREATE INDEX IF NOT EXISTS idx_audit_date ON audit_log(created_at);
