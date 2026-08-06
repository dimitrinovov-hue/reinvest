# ReInvest

Wirtschaftlichkeitsrechner für Immobilien-Kapitalanlagen – reproduziert die Berechnungslogik der Excel-Seite „Cockpit" (inkl. 50-Jahres-Prognose für Wert, AfA, bis zu 4 Darlehen, Cashflow und Steuern).

## Datenbank einrichten (Neon, kostenlos)

Die gespeicherten Objekte liegen in einer Postgres-Datenbank – dauerhaft kostenlos bei [Neon](https://neon.tech):

1. Bei [neon.tech](https://neon.tech) kostenlos registrieren (Login z. B. mit GitHub).
2. Ein neues Projekt anlegen, z. B. "reinvest".
3. Im Projekt-Dashboard die **Connection String** kopieren (Format `postgresql://benutzer:passwort@...neon.tech/dbname?sslmode=require`).
4. Im Projektordner die Datei `.env.example` zu `.env` kopieren und dort die kopierte URL bei `DATABASE_URL` einsetzen.

Die `.env`-Datei enthält ein Passwort und wird über `.gitignore` bewusst **nicht** mit zu GitHub hochgeladen.

## Lokal starten

Voraussetzung: [Node.js](https://nodejs.org) Version 18 oder neuer.

```bash
npm install
npm start
```

Danach im Browser öffnen: http://localhost:3000

Über den Button „PDF-Bericht" im Formular kannst du jederzeit einen kompakten, bankfähigen Investitionsbericht (2 Seiten: Objektdaten, Kennzahlen, Finanzierung, Cashflow, Prognose, Break-Even) als PDF herunterladen – auch ohne das Objekt vorher zu speichern.

## Deployment über GitHub + Render

1. Projekt zu GitHub pushen.
2. Bei [Render](https://render.com) mit GitHub anmelden, **New +** → **Web Service**, das Repository verbinden.
3. Build-Befehl: `npm install` · Start-Befehl: `npm start` · Instance Type: **Free**.
4. Unter **Environment** die Variable `DATABASE_URL` eintragen (der gleiche Wert wie in deiner lokalen `.env`, aus dem Neon-Dashboard).
5. **Create Web Service** klicken – fertig. Der Dienst baut ab jetzt bei jedem Push zu GitHub automatisch neu.

Ein persistentes Disk-Volume ist **nicht** nötig, da die Daten extern bei Neon liegen – das funktioniert daher auch auf Renders kostenlosem Plan dauerhaft (der hat selbst kein persistentes Dateisystem).

## Hinweise zu Vereinfachungen gegenüber der Original-Excel

- Der „MFH-Kalkulator"-Reiter ist nicht angebunden; ReInvest nutzt immer die direkt eingegebene Nettokaltmiete (im Original ohnehin der Standard).
- Zinssatz und Tilgung bleiben über die gesamte Darlehenslaufzeit konstant (Standard-Annuitätendarlehen). Jährliche manuelle Anpassungen (Zinsänderung, Sondertilgung) sind nicht abgebildet, da im Original-Workbook ungenutzt.
- Denkmal-AfA sowie die weiteren Excel-Reiter (Bankgespräch, Szenarien, Sanierungsplaner, Diagramme, Haushaltsrechnung, Vermögensaufstellung, Möbliertes Wohnen) sind nicht Teil dieser ersten Version.

Ergebnisse eigenständig prüfen; dieses Tool ersetzt keine Rechts-, Steuer- oder Finanzberatung.
