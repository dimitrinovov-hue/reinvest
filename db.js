// ReInvest – Datenzugriff
// Nutzt eine Postgres-Datenbank (z. B. kostenlos bei Neon) statt einer
// lokalen Datei, damit die gespeicherten Objekte unabhängig vom
// Hosting-Anbieter dauerhaft erhalten bleiben.
const { Pool } = require("pg");

if (!process.env.DATABASE_URL) {
  console.error(
    "Fehler: Umgebungsvariable DATABASE_URL fehlt. Bitte die Postgres-Verbindungs-URL setzen " +
      "(lokal z. B. in einer .env-Datei, bei Render unter 'Environment')."
  );
  process.exit(1);
}

// Neon & die meisten Cloud-Postgres-Anbieter verlangen SSL. Das erkennt man
// an "sslmode=require" in der Connection-URL, die man von dort kopiert.
const useSsl = process.env.DATABASE_URL.includes("sslmode=require");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: useSsl ? { rejectUnauthorized: false } : false,
});

// Tabelle beim Start sicherstellen. `ready` wird von jeder Funktion zuerst
// abgewartet, damit keine Anfrage auf eine noch nicht existierende Tabelle trifft.
const ready = pool
  .query(`
    CREATE TABLE IF NOT EXISTS objects (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      data JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL
    )
  `)
  .then(() =>
    // Einzeilige Tabelle (id fest = 1) für die App-weiten Einstellungen
    // (Theme, Standardwerte für neue Objekte, PDF-Abschnitte).
    pool.query(`
      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL
      )
    `)
  )
  .catch((err) => {
    console.error("Datenbank-Setup fehlgeschlagen:", err.message);
    process.exit(1);
  });

// Liefert auch `data` mit (nicht nur die Kurzangaben), damit das Frontend
// daraus die Vergleichs-Kennzahlen für die Objektliste berechnen kann.
async function listObjects() {
  await ready;
  const { rows } = await pool.query("SELECT id, name, data, created_at, updated_at FROM objects ORDER BY updated_at DESC");
  return rows;
}

async function getObject(id) {
  await ready;
  const { rows } = await pool.query("SELECT * FROM objects WHERE id = $1", [id]);
  return rows[0] || null;
}

async function createObject(name, data) {
  await ready;
  const now = new Date().toISOString();
  const { rows } = await pool.query(
    "INSERT INTO objects (name, data, created_at, updated_at) VALUES ($1, $2, $3, $4) RETURNING *",
    [name, JSON.stringify(data), now, now]
  );
  return rows[0];
}

async function updateObject(id, name, data) {
  await ready;
  const now = new Date().toISOString();
  const { rows } = await pool.query(
    "UPDATE objects SET name = $1, data = $2, updated_at = $3 WHERE id = $4 RETURNING *",
    [name, JSON.stringify(data), now, id]
  );
  return rows[0] || null;
}

async function deleteObject(id) {
  await ready;
  const { rowCount } = await pool.query("DELETE FROM objects WHERE id = $1", [id]);
  return rowCount > 0;
}

async function getSettings() {
  await ready;
  const { rows } = await pool.query("SELECT data FROM settings WHERE id = 1");
  return rows[0] ? rows[0].data : null;
}

async function saveSettings(data) {
  await ready;
  const now = new Date().toISOString();
  const { rows } = await pool.query(
    `INSERT INTO settings (id, data, updated_at) VALUES (1, $1, $2)
     ON CONFLICT (id) DO UPDATE SET data = $1, updated_at = $2
     RETURNING data`,
    [JSON.stringify(data), now]
  );
  return rows[0].data;
}

module.exports = { listObjects, getObject, createObject, updateObject, deleteObject, getSettings, saveSettings };
