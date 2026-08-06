// ReInvest – Datenzugriff (SQLite-Datei, kein separater Datenbankserver nötig)
// Nutzt Node's eingebautes node:sqlite (ab Node 22) – dadurch entfällt jede
// native Kompilierung/Zusatzabhängigkeit für die Datenbank.
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const dbPath = path.join(__dirname, "data.sqlite");
const db = new DatabaseSync(dbPath);

// WAL beschleunigt gleichzeitige Zugriffe; auf manchen Netzwerk-/Container-
// Dateisystemen wird das nicht unterstützt – dann einfach beim Standard bleiben.
try {
  db.exec("PRAGMA journal_mode = WAL");
} catch (err) {
  console.warn("Hinweis: WAL-Journal-Modus nicht verfügbar, nutze Standard-Modus.");
}

db.exec(`
  CREATE TABLE IF NOT EXISTS objects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )
`);

function listObjects() {
  return db
    .prepare("SELECT id, name, created_at, updated_at FROM objects ORDER BY updated_at DESC")
    .all();
}

function getObject(id) {
  const row = db.prepare("SELECT * FROM objects WHERE id = ?").get(id);
  if (!row) return null;
  return { ...row, data: JSON.parse(row.data) };
}

function createObject(name, data) {
  const now = new Date().toISOString();
  const info = db
    .prepare("INSERT INTO objects (name, data, created_at, updated_at) VALUES (?, ?, ?, ?)")
    .run(name, JSON.stringify(data), now, now);
  return getObject(info.lastInsertRowid);
}

function updateObject(id, name, data) {
  const now = new Date().toISOString();
  const info = db
    .prepare("UPDATE objects SET name = ?, data = ?, updated_at = ? WHERE id = ?")
    .run(name, JSON.stringify(data), now, id);
  if (info.changes === 0) return null;
  return getObject(id);
}

function deleteObject(id) {
  const info = db.prepare("DELETE FROM objects WHERE id = ?").run(id);
  return info.changes > 0;
}

module.exports = { listObjects, getObject, createObject, updateObject, deleteObject };
