// ReInvest – Server
// Liefert die statische Web-App aus und stellt eine kleine REST-API
// zum Speichern/Laden/Bearbeiten von Immobilien-Objekten bereit.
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
app.get("/api/objects", (req, res) => {
  res.json(db.listObjects());
});

// Ein einzelnes Objekt inkl. aller Eingabedaten
app.get("/api/objects/:id", (req, res) => {
  const obj = db.getObject(req.params.id);
  if (!obj) return res.status(404).json({ error: "Objekt nicht gefunden" });
  res.json(obj);
});

// Neues Objekt anlegen
app.post("/api/objects", (req, res) => {
  const { name, data } = req.body;
  if (!name || !data) return res.status(400).json({ error: "name und data sind erforderlich" });
  const obj = db.createObject(name, data);
  res.status(201).json(obj);
});

// Bestehendes Objekt aktualisieren
app.put("/api/objects/:id", (req, res) => {
  const { name, data } = req.body;
  if (!name || !data) return res.status(400).json({ error: "name und data sind erforderlich" });
  const obj = db.updateObject(req.params.id, name, data);
  if (!obj) return res.status(404).json({ error: "Objekt nicht gefunden" });
  res.json(obj);
});

// Objekt löschen
app.delete("/api/objects/:id", (req, res) => {
  const ok = db.deleteObject(req.params.id);
  if (!ok) return res.status(404).json({ error: "Objekt nicht gefunden" });
  res.status(204).end();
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
