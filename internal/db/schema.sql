-- المخطط الإصدار 1. كل الكميات تُخزَّن بأصغر وحدة قياس (أعداد صحيحة).
-- التواريخ UTC بصيغة ISO-8601 (مثل 2026-11-29T13:06:00Z).

CREATE TABLE IF NOT EXISTS users (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS warehouses (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  notes      TEXT NOT NULL DEFAULT '',
  is_active  INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS departments (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE,
  notes      TEXT NOT NULL DEFAULT '',
  is_active  INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

CREATE TABLE IF NOT EXISTS items (
  id           INTEGER PRIMARY KEY,
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  name         TEXT NOT NULL,
  base_unit    TEXT NOT NULL,
  balance      INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
  min_qty      INTEGER NOT NULL DEFAULT 0 CHECK (min_qty >= 0),
  warn_percent INTEGER NOT NULL DEFAULT 20 CHECK (warn_percent BETWEEN 0 AND 1000),
  is_active    INTEGER NOT NULL DEFAULT 1,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (warehouse_id, name)
);
CREATE INDEX IF NOT EXISTS idx_items_wh ON items(warehouse_id);

-- كل وحدات الصنف بما فيها الأساس (المعامل = 1). كيلو=1000، كيس=50000 ...
CREATE TABLE IF NOT EXISTS item_units (
  id      INTEGER PRIMARY KEY,
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  name    TEXT NOT NULL,
  factor  INTEGER NOT NULL CHECK (factor >= 1),
  UNIQUE (item_id, name)
);
CREATE INDEX IF NOT EXISTS idx_units_item ON item_units(item_id);

-- سجل لا يُعدَّل ولا يُحذف. delta موجب للزيادة وسالب للنقصان.
CREATE TABLE IF NOT EXISTS movements (
  id            INTEGER PRIMARY KEY,
  user_id       INTEGER NOT NULL DEFAULT 1 REFERENCES users(id),
  item_id       INTEGER NOT NULL REFERENCES items(id),
  warehouse_id  INTEGER NOT NULL REFERENCES warehouses(id),
  type          TEXT NOT NULL CHECK (type IN ('in','out','transfer_out','transfer_in','waste','adjust')),
  delta         INTEGER NOT NULL CHECK (delta <> 0),
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  department_id INTEGER REFERENCES departments(id),
  transfer_id   TEXT,
  note          TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_mov_item ON movements(item_id);
CREATE INDEX IF NOT EXISTS idx_mov_date ON movements(created_at);
CREATE INDEX IF NOT EXISTS idx_mov_wh   ON movements(warehouse_id, created_at);
CREATE INDEX IF NOT EXISTS idx_mov_dept ON movements(department_id, created_at);
CREATE INDEX IF NOT EXISTS idx_mov_tr   ON movements(transfer_id);
