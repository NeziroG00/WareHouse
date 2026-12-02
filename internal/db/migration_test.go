package db

import (
	"database/sql"
	"path/filepath"
	"testing"
)

func TestV2MigrationPreservesFullMovementHistory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "old.db")
	d, err := open(path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(schemaV1); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec("PRAGMA user_version = 1"); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO users(id,name) VALUES(1,'المستخدم')`); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO warehouses(id,name) VALUES(1,'مخزن')`); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO items(id,warehouse_id,name,base_unit,balance) VALUES(1,1,'سكر','كجم',5)`); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO item_units(item_id,name,factor) VALUES(1,'كجم',1)`); err != nil {
		t.Fatal(err)
	}
	if _, err := d.Exec(`INSERT INTO movements(user_id,item_id,warehouse_id,type,delta,balance_after,note) VALUES(1,1,1,'in',5,5,'قديم')`); err != nil {
		t.Fatal(err)
	}
	if err := d.Close(); err != nil {
		t.Fatal(err)
	}

	m, err := NewManager(path)
	if err != nil {
		t.Fatal(err)
	}
	defer m.Close()
	var count int
	if err := m.DB().QueryRow(`SELECT count(*) FROM movements`).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 1 {
		t.Fatalf("lost movement: %d", count)
	}
	var note string
	if err := m.DB().QueryRow(`SELECT note FROM movements`).Scan(&note); err != nil {
		t.Fatal(err)
	}
	if note != "قديم" {
		t.Fatalf("note=%q", note)
	}
}

var _ *sql.DB
