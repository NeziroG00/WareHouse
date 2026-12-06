-- الترحيل v3: جداول الصندوق (BoxMUT). كل المبالغ أعداد صحيحة بأصغر وحدة (مثلاً دينار = 1000).

-- جلسة الدرج: من فتحه حتى إغلاقه. لا يمكن وجود أكثر من جلسة مفتوحة.
CREATE TABLE cash_sessions (
  id        INTEGER PRIMARY KEY,
  label     TEXT NOT NULL DEFAULT '',
  status    TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  opened_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  closed_at TEXT
);
CREATE UNIQUE INDEX idx_cash_sessions_one_open ON cash_sessions(status) WHERE status = 'open';
CREATE INDEX idx_cash_sessions_opened ON cash_sessions(opened_at);
CREATE INDEX idx_cash_sessions_closed ON cash_sessions(closed_at);

-- المبالغ الخارجة من الدرج. المبلغ 0 يعني «ملغاة» (صُحّحت إلى صفر) ولا يوجد حذف.
CREATE TABLE cash_expenses (
  id           INTEGER PRIMARY KEY,
  session_id   INTEGER NOT NULL REFERENCES cash_sessions(id),
  amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
  purpose      TEXT NOT NULL,
  note         TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX idx_cash_expenses_session ON cash_expenses(session_id);
CREATE INDEX idx_cash_expenses_created ON cash_expenses(created_at);

-- إغلاق الجلسة: المبلغ في الكشف الورقي، والمبلغ الفعلي، والفرق وسببه.
CREATE TABLE cash_closings (
  id                      INTEGER PRIMARY KEY,
  session_id              INTEGER NOT NULL UNIQUE REFERENCES cash_sessions(id),
  paper_minor             INTEGER NOT NULL CHECK (paper_minor >= 0),
  counted_minor           INTEGER NOT NULL CHECK (counted_minor >= 0),
  sheet_includes_expenses INTEGER NOT NULL DEFAULT 0,
  expenses_minor          INTEGER NOT NULL,
  expected_minor          INTEGER NOT NULL,
  diff_minor              INTEGER NOT NULL,
  shortage_reason         TEXT NOT NULL DEFAULT '',
  note                    TEXT NOT NULL DEFAULT '',
  created_at              TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- سجل التصحيحات: كل تصحيح يحفظ الحالة قبله وبعده وسببه.
CREATE TABLE cash_corrections (
  id          INTEGER PRIMARY KEY,
  entity      TEXT NOT NULL CHECK (entity IN ('expense','closing')),
  entity_id   INTEGER NOT NULL,
  session_id  INTEGER NOT NULL REFERENCES cash_sessions(id),
  before_json TEXT NOT NULL,
  after_json  TEXT NOT NULL,
  reason      TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX idx_cash_corrections_entity ON cash_corrections(entity, entity_id);
CREATE INDEX idx_cash_corrections_session ON cash_corrections(session_id);
CREATE INDEX idx_cash_corrections_created ON cash_corrections(created_at);

-- منع الحذف على مستوى قاعدة البيانات نفسها (حماية إضافية فوق الواجهة).
CREATE TRIGGER trg_cash_sessions_no_delete BEFORE DELETE ON cash_sessions
BEGIN SELECT RAISE(ABORT, 'لا يمكن حذف السجلات بعد تدوينها'); END;

CREATE TRIGGER trg_cash_expenses_no_delete BEFORE DELETE ON cash_expenses
BEGIN SELECT RAISE(ABORT, 'لا يمكن حذف السجلات بعد تدوينها'); END;

CREATE TRIGGER trg_cash_closings_no_delete BEFORE DELETE ON cash_closings
BEGIN SELECT RAISE(ABORT, 'لا يمكن حذف السجلات بعد تدوينها'); END;

CREATE TRIGGER trg_cash_corrections_no_delete BEFORE DELETE ON cash_corrections
BEGIN SELECT RAISE(ABORT, 'لا يمكن حذف السجلات بعد تدوينها'); END;

CREATE TRIGGER trg_cash_corrections_no_update BEFORE UPDATE ON cash_corrections
BEGIN SELECT RAISE(ABORT, 'لا يمكن تعديل سجل التصحيحات'); END;

-- الجلسة المغلقة لا تُعاد فتحها.
CREATE TRIGGER trg_cash_sessions_stay_closed BEFORE UPDATE OF status ON cash_sessions
WHEN OLD.status = 'closed' AND NEW.status <> 'closed'
BEGIN SELECT RAISE(ABORT, 'لا يمكن إعادة فتح جلسة مغلقة'); END;
