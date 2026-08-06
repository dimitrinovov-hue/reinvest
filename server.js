// ReInvest – Server
// Liefert die statische Web-App aus und stellt eine kleine REST-API
// zum Speichern/Laden/Bearbeiten von Immobilien-Objekten bereit.
require("dotenv").config(); // lädt lokal eine .env-Datei; bei Render kommen die Variablen aus dem Dashboard
const express = require("express");
const path = require("path");
const db = require("./db");
const { compute } = require("./public/calc.js");
const { generateReport } = require("./report");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

// --- REST-API ---------------------------------------------------------

// Liste aller gespeicherten Objekte (ohne die vollen Berechnungsdaten)
app.get("/api/objects", async (req, res) => {
  try {
    res.json(await db.listObjects());
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Datenbankfehler beim Laden der Objektliste." });
  }
});

// Ein einzelnes Objekt inkl. aller Eingabedaten
app.get("/api/objects/:id", async (req, res) => {
  try {
    const obj = await db.getObject(req.params.id);
    if (!obj) return res.status(404).json({ error: "Objekt nicht gefunden" });
    res.json(obj);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Datenbankfehler beim Laden des Objekts." });
  }
});

// Neues Objekt anlegen
app.post("/api/objects", async (req, res) => {
  const { name, data } = req.body;
  if (!name || !data) return res.status(400).json({ error: "name und data sind erforderlich" });
  try {
    const obj = await db.createObject(name, data);
    res.status(201).json(obj);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Datenbankfehler beim Speichern." });
  }
});

// Bestehendes Objekt aktualisieren
app.put("/api/objects/:id", async (req, res) => {
  const { name, data } = req.body;
  if (!name || !data) return res.status(400).json({ error: "name und data sind erforderlich" });
  try {
    const obj = await db.updateObject(req.params.id, name, data);
    if (!obj) return res.status(404).json({ error: "Objekt nicht gefunden" });
    res.json(obj);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Datenbankfehler beim Aktualisieren." });
  }
});

// Objekt löschen
app.delete("/api/objects/:id", async (req, res) => {
  try {
    const ok = await db.deleteObject(req.params.id);
    if (!ok) return res.status(404).json({ error: "Objekt nicht gefunden" });
    res.status(204).end();
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Datenbankfehler beim Löschen." });
  }
});

// PDF-Bericht für ein Objekt erzeugen (funktioniert auch für noch
// ungespeicherte Eingaben, da Name + Daten direkt mitgeschickt werden)
app.post("/api/report", (req, res) => {
  const { name, data } = req.body;
  if (!data) return res.status(400).json({ error: "data ist erforderlich" });

  let result;
  try {
    result = compute(data);
  } catch (err) {
    console.error(err);
    return res.status(400).json({ error: "Berechnung fehlgeschlagen. Bitte Eingaben prüfen." });
  }

  const safeName = (name || "ReInvest-Bericht").replace(/[^a-z0-9äöüß _-]+/gi, "").trim() || "ReInvest-Bericht";
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${safeName}.pdf"`);

  generateReport(res, name, data, result);
});

app.listen(PORT, () => {
  console.log(`ReInvest läuft auf http://localhost:${PORT}`);
});
