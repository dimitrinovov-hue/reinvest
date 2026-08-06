# ReInvest

Wirtschaftlichkeitsrechner für Immobilien-Kapitalanlagen – reproduziert die Berechnungslogik der Excel-Seite „Cockpit" (inkl. 50-Jahres-Prognose für Wert, AfA, bis zu 4 Darlehen, Cashflow und Steuern).

## Lokal starten

Voraussetzung: [Node.js](https://nodejs.org) Version 22.5 oder neuer (wegen der eingebauten `node:sqlite`-Datenbank).

```bash
npm install
npm start
```

Danach im Browser öffnen: http://localhost:3000

Die Daten werden in der Datei `data.sqlite` im Projektordner gespeichert (wird beim ersten Start automatisch angelegt).

Über den Button „PDF-Bericht" im Formular kannst du jederzeit einen kompakten, bankfähigen Investitionsbericht (2 Seiten: Objektdaten, Kennzahlen, Finanzierung, Cashflow, Prognose, Break-Even) als PDF herunterladen – auch ohne das Objekt vorher zu speichern.

## Deployment über GitHub

1. Projekt in ein GitHub-Repository pushen (`git init`, `git add .`, `git commit`, `git push`).
2. Bei einem Hosting-Dienst, der sich mit GitHub verbindet und Node.js unterstützt, anmelden – z. B. [Render](https://render.com) oder [Railway](https://railway.app) (beide haben kostenlose Einstiegspläne).
3. Neues Web-Projekt anlegen und das GitHub-Repository verknüpfen.
4. Als Node-Version **22** einstellen (wichtig wegen `node:sqlite`).
5. Build-Befehl: `npm install` · Start-Befehl: `npm start`.
6. Einen **persistenten Speicher/Volume** für den Projektordner aktivieren, damit `data.sqlite` nach einem Neustart nicht verloren geht (bei Render z. B. unter „Disks").
7. Deployen – der Dienst baut bei jedem Push zu GitHub automatisch neu.

## Hinweise zu Vereinfachungen gegenüber der Original-Excel

- Der „MFH-Kalkulator"-Reiter ist nicht angebunden; ReInvest nutzt immer die direkt eingegebene Nettokaltmiete (im Original ohnehin der Standard).
- Zinssatz und Tilgung bleiben über die gesamte Darlehenslaufzeit konstant (Standard-Annuitätendarlehen). Jährliche manuelle Anpassungen (Zinsänderung, Sondertilgung) sind nicht abgebildet, da im Original-Workbook ungenutzt.
- Denkmal-AfA sowie die weiteren Excel-Reiter (Bankgespräch, Szenarien, Sanierungsplaner, Diagramme, Haushaltsrechnung, Vermögensaufstellung, Möbliertes Wohnen) sind nicht Teil dieser ersten Version.

Ergebnisse eigenständig prüfen; dieses Tool ersetzt keine Rechts-, Steuer- oder Finanzberatung.
