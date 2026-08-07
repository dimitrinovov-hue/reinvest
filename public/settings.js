// ReInvest – App-Einstellungen
// Läuft wie calc.js sowohl im Browser als auch in Node (server.js).

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ReInvestSettings = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // Vorbelegung für neue Objekte: nur die "Annahmen", die üblicherweise über
  // alle Deals hinweg gleich bleiben (Prozentsätze, Finanzierungskonditionen,
  // Prognose-Steigerungen, Steuersatz). Objekt-spezifische Werte (Adresse,
  // Kaufpreis, Wohnfläche, Miete, Kaufdatum ...) bleiben bewusst außen vor.
  function defaultObjectDefaults() {
    return {
      kaufpreis: {
        maklerPct: 0.0357,
        notarPct: 0.015,
        grundbuchPct: 0.005,
        grunderwerbPct: 0.065,
        sonstigePct: 0,
      },
      miete: {
        afaSatz: 0.02,
        anteilGebaeude: 0.85,
        mietausfallPct: 0,
        instandhaltungProQm: 0,
        kostensteigerung: 0.02,
        mietsteigerung: 0.03,
        wertsteigerung: 0.02,
      },
      finanzierung: {
        darlehen1Pct: 1,
        darlehen1Zins: 0.04,
        darlehen1Tilgung: 0.01,
      },
      steuer: {
        grenzsteuersatz: 0.42,
      },
      ansicht: {
        kaufpreisfaktor: 15,
      },
    };
  }

  function defaultPdfSections() {
    return {
      objektdaten: true,
      kennzahlenHeute: true,
      finanzierung: true,
      cashflowHeute: true,
      prognoseZieljahr: true,
      breakEven: true,
    };
  }

  function defaultSettings() {
    return {
      theme: "dark",
      objectDefaults: defaultObjectDefaults(),
      pdfSections: defaultPdfSections(),
    };
  }

  // Tiefes Merge von gespeicherten Einstellungen über die Defaults, damit neu
  // hinzugekommene Settings-Felder (z. B. nach einem Update) nicht fehlen.
  function mergeSettings(saved) {
    const base = defaultSettings();
    if (!saved || typeof saved !== "object") return base;
    return {
      theme: saved.theme === "light" ? "light" : "dark",
      objectDefaults: deepMerge(base.objectDefaults, saved.objectDefaults),
      pdfSections: Object.assign({}, base.pdfSections, saved.pdfSections || {}),
    };
  }

  function deepMerge(target, source) {
    if (!source || typeof source !== "object") return target;
    const result = {};
    Object.keys(target).forEach((key) => {
      const t = target[key];
      const s = source[key];
      if (t && typeof t === "object" && !Array.isArray(t)) {
        result[key] = deepMerge(t, s);
      } else {
        result[key] = s !== undefined ? s : t;
      }
    });
    return result;
  }

  return { defaultSettings, defaultObjectDefaults, defaultPdfSections, mergeSettings };
});
