// ReInvest – Berechnungs-Engine
// Reproduziert 1:1 die Formeln der Excel-Seiten "Cockpit", "Miete, Cashflow, Steuern"
// und "Wert, AfA, Darlehen" aus re_kalk v1.xlsx.
//
// Läuft sowohl im Browser (public/script.js) als auch in Node (Tests) —
// darum kein `require`/`module.exports`-Zwang, sondern universelles Export-Pattern.

(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ReInvestCalc = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const PROJECTION_YEARS = 50; // entspricht Excel-Spalten D:BA

  // ---------------------------------------------------------------------
  // Default-Eingaben für ein neues Objekt (sinnvolle Startwerte)
  // ---------------------------------------------------------------------
  function defaultInput() {
    const today = new Date();
    const kaufjahr = today.getFullYear();
    // Lokales Datum (nicht UTC), damit z. B. um Mitternacht kein falscher Tag entsteht.
    const heuteIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    return {
      objekt: {
        adresse: "",
        kaufdatum: heuteIso,
        wohnflaeche: 60,
        kuerzel: "",
        stellplaetze: 0,
      },
      kaufpreis: {
        betrag: 100000,
        maklerPct: 0.0357,
        notarPct: 0.015,
        grundbuchPct: 0.005,
        grunderwerbPct: 0.065,
        sonstigePct: 0,
      },
      investitionen: [
        { was: "Küche", kosten: 0, steuerlich: "Aktivieren", wertsteig: 0 },
        { was: "Sonstiges", kosten: 0, steuerlich: "Aktivieren", wertsteig: 0 },
        { was: "Sonstiges", kosten: 0, steuerlich: "Aktivieren", wertsteig: 0 },
        { was: "Sonstiges", kosten: 0, steuerlich: "Aktivieren", wertsteig: 0 },
      ],
      miete: {
        kaltmieteGesamt: 500,
        stellplaetzeMiete: 0,
        sonstigeMiete: 0,
        afaSatz: 0.02,
        anteilGebaeude: 0.85,
        mietausfallPct: 0,
        instandhaltungProQm: 0,
        kostensteigerung: 0.02,
        mietsteigerung: 0.03,
        wertsteigerung: 0.02,
      },
      bewirtschaftung: {
        hausgeldUmlagefaehig: 0,
        grundsteuer: 0,
        hausgeldNichtUmlagefaehig: 0,
        wegRuecklage: 0,
        umlagefaehigDetails: [0, 0, 0, 0, 0],
        nichtUmlagefaehigDetails: [0, 0, 0, 0, 0],
      },
      finanzierung: {
        darlehen1Pct: 1,
        darlehen1Zins: 0.04,
        darlehen1Tilgung: 0.01,
        darlehen2Betrag: 0,
        darlehen2Zins: 0.02,
        darlehen2Tilgung: 0.02,
        darlehen3Betrag: 0,
        darlehen3Zins: 0.02,
        darlehen3Tilgung: 0.02,
        darlehen4Betrag: 0,
        darlehen4Zins: 0.02,
        darlehen4Tilgung: 0.02,
      },
      steuer: {
        grenzsteuersatz: 0.42,
      },
      ansicht: {
        zieljahr: kaufjahr + 10,
        kaufpreisfaktor: 15,
      },
    };
  }

  // Fest hinterlegte Ampel-Schwellwerte (Excel-Seite "Konfiguration")
  const SCHWELLEN = {
    bruttomietrendite: { gruen: 0.05, gelb: 0.04 },
    nettomietrendite: { gruen: 0.04, gelb: 0.03 },
    eigenkapitalrendite: { gruen: 0.2, gelb: 0.1 },
  };

  function ampel(value, gruen, gelb, hoeherIstBesser = true) {
    if (value === null || value === undefined || Number.isNaN(value)) return "neutral";
    if (hoeherIstBesser) {
      if (value >= gruen) return "gruen";
      if (value >= gelb) return "gelb";
      return "rot";
    }
    if (value <= gruen) return "gruen";
    if (value <= gelb) return "gelb";
    return "rot";
  }

  function sum(arr) {
    return arr.reduce((a, b) => a + (Number(b) || 0), 0);
  }

  // ---------------------------------------------------------------------
  // Annuitätendarlehen: konstante Annuität, wie in "Wert, AfA, Darlehen"
  // (Zinsänderung / Sondertilgung / Neue Soll-Tilgung werden im MVP nicht
  // unterstützt – im Original-Workbook ebenfalls ungenutzt)
  // ---------------------------------------------------------------------
  function amortisiere(principal, zins, anfTilgung, jahre) {
    const rows = [];
    let balanceStart = principal;
    let annuitaet = principal > 0 ? principal * (zins + anfTilgung) : 0;

    for (let y = 0; y < jahre; y++) {
      const interest = zins * balanceStart;
      let tilgung;
      if (y === 0) {
        tilgung = anfTilgung * balanceStart;
      } else {
        tilgung = Math.min(balanceStart, Math.max(annuitaet - interest, 0));
      }
      const balanceEnde = Math.max(balanceStart - tilgung, 0);
      rows.push({ balanceStart, interest, tilgung, balanceEnde });
      balanceStart = balanceEnde;
    }
    return rows;
  }

  function ersteJahrMitBedingung(arr, kaufjahr, pred) {
    const idx = arr.findIndex(pred);
    return idx === -1 ? null : { jahr: kaufjahr + idx, index: idx };
  }

  // ---------------------------------------------------------------------
  // Haupt-Berechnung
  // ---------------------------------------------------------------------
  function compute(input) {
    const objekt = input.objekt;
    const kp = input.kaufpreis;
    const invest = input.investitionen;
    const miete = input.miete;
    const bew = input.bewirtschaftung;
    const fin = input.finanzierung;
    const steuer = input.steuer;
    const ansicht = input.ansicht;

    const wohnflaeche = Number(objekt.wohnflaeche) || 0;
    const kaufjahr = new Date(objekt.kaufdatum).getFullYear() || new Date().getFullYear();

    // --- Kaufpreis und Kaufnebenkosten ---------------------------------
    const kaufpreis = Number(kp.betrag) || 0;
    const kaufpreisProQm = wohnflaeche ? kaufpreis / wohnflaeche : 0;
    const nebenkosten = {
      makler: kp.maklerPct * kaufpreis,
      notar: kp.notarPct * kaufpreis,
      grundbuch: kp.grundbuchPct * kaufpreis,
      grunderwerb: kp.grunderwerbPct * kaufpreis,
      sonstige: kp.sonstigePct * kaufpreis,
    };
    const nebenkostenPctSumme = sum([kp.maklerPct, kp.notarPct, kp.grundbuchPct, kp.grunderwerbPct, kp.sonstigePct]);
    const nebenkostenSumme = sum(Object.values(nebenkosten));

    // --- Anfängliche Investitionen --------------------------------------
    const investKostenSumme = sum(invest.map((i) => i.kosten));
    const investWertsteigSumme = sum(invest.map((i) => i.wertsteig));
    const investAktivierteSumme = sum(invest.filter((i) => i.steuerlich === "Aktivieren").map((i) => i.kosten));
    const neuerWert = kaufpreis + investWertsteigSumme;
    const grenze15Pct = 0.15 * miete.anteilGebaeude * (kaufpreis + nebenkostenSumme) * 1.19;

    // --- Gesamtinvestitionskosten ---------------------------------------
    const gesamtinvestitionskosten = kaufpreis + nebenkostenSumme + investKostenSumme;

    // --- Miete pro Monat --------------------------------------------------
    const kaltmieteProQm = wohnflaeche ? Number(miete.kaltmieteGesamt) / wohnflaeche : 0;
    const nettokaltmieteHeute =
      Number(miete.kaltmieteGesamt) + Number(miete.stellplaetzeMiete) + Number(miete.sonstigeMiete);
    const nettokaltmieteEffektivHeute = nettokaltmieteHeute; // MFH-Kalkulator im MVP nicht angebunden

    // --- Bewirtschaftungskosten pro Monat --------------------------------
    const umlagefaehigDetailSumme = sum(bew.umlagefaehigDetails);
    const nichtUmlagefaehigDetailSumme = sum(bew.nichtUmlagefaehigDetails);
    const umlagefaehigSumme = Number(bew.hausgeldUmlagefaehig) + Number(bew.grundsteuer) + umlagefaehigDetailSumme;
    const hausgeldGesamt = Number(bew.hausgeldUmlagefaehig) + Number(bew.hausgeldNichtUmlagefaehig);

    const warmmieteHeute = nettokaltmieteEffektivHeute + umlagefaehigSumme;

    const eigeneInstandhaltungRuecklage = (wohnflaeche * Number(miete.instandhaltungProQm)) / 12;
    const kalkulatorischerMietausfall = Number(miete.mietausfallPct) * warmmieteHeute;
    const nichtUmlagefaehigSumme =
      Number(bew.hausgeldNichtUmlagefaehig) +
      eigeneInstandhaltungRuecklage +
      kalkulatorischerMietausfall +
      nichtUmlagefaehigDetailSumme;

    const bewirtschaftungInsgesamt = umlagefaehigSumme + nichtUmlagefaehigSumme;
    const bewirtschaftungPctNettokaltmiete = nettokaltmieteEffektivHeute
      ? nichtUmlagefaehigSumme / nettokaltmieteEffektivHeute
      : 0;

    const empfohleneInstandhaltungRuecklage = wohnflaeche
      ? ((miete.anteilGebaeude * kaufpreis) * (1.5 / 80) - 12 * Number(bew.wegRuecklage)) / wohnflaeche
      : 0;

    // --- AfA-Basis ---------------------------------------------------------
    const afaBasis = miete.anteilGebaeude * (kaufpreis + nebenkostenSumme) + investAktivierteSumme;

    // --- Finanzierung: 4 Darlehen -------------------------------------------
    const darlehen = [
      { betrag: fin.darlehen1Pct * kaufpreis, zins: fin.darlehen1Zins, tilgung: fin.darlehen1Tilgung },
      { betrag: Number(fin.darlehen2Betrag) || 0, zins: fin.darlehen2Zins, tilgung: fin.darlehen2Tilgung },
      { betrag: Number(fin.darlehen3Betrag) || 0, zins: fin.darlehen3Zins, tilgung: fin.darlehen3Tilgung },
      { betrag: Number(fin.darlehen4Betrag) || 0, zins: fin.darlehen4Zins, tilgung: fin.darlehen4Tilgung },
    ];

    const darlehenssummeGesamt = sum(darlehen.map((d) => d.betrag));
    const eigenkapital = gesamtinvestitionskosten - darlehenssummeGesamt;
    const zinssatzGewichtet = darlehenssummeGesamt
      ? sum(darlehen.map((d) => d.zins * d.betrag)) / darlehenssummeGesamt
      : null;
    const tilgungGewichtet = darlehenssummeGesamt
      ? sum(darlehen.map((d) => d.tilgung * d.betrag)) / darlehenssummeGesamt
      : null;

    const darlehenKapitaldienstMonat = darlehen.map((d) => ((d.zins + d.tilgung) * d.betrag) / 12);
    const kapitaldienstGesamtMonat = sum(darlehenKapitaldienstMonat);

    // Tilgungspläne über PROJECTION_YEARS Jahre je Darlehen
    const plaene = darlehen.map((d) => amortisiere(d.betrag, d.zins, d.tilgung, PROJECTION_YEARS));

    function jahrVolltilgung(planIdx) {
      const plan = plaene[planIdx];
      if (darlehen[planIdx].betrag <= 0) return kaufjahr; // kein Darlehen -> "sofort getilgt"
      const idx = plan.findIndex((r) => r.balanceEnde <= 0.005);
      return idx === -1 ? null : kaufjahr + idx;
    }

    // --- 50-Jahres-Engine: Wert, AfA, Miete, Cashflow, Steuern -------------
    const jahre = [];
    let wertJahresanfang = neuerWert;
    let afaKumuliert = 0;
    let nettokaltmiete = nettokaltmieteEffektivHeute;
    // Eigene Zeitreihe nur für die Wohnfläche (ohne Stellplätze/Sonstiges),
    // damit "€/m²"-Kennzahlen nicht durch Stellplatzmieten verzerrt werden.
    let kaltmieteWohnflaeche = Number(miete.kaltmieteGesamt);
    let umlagefaehigKosten = umlagefaehigSumme;

    for (let y = 0; y < PROJECTION_YEARS; y++) {
      if (y > 0) {
        nettokaltmiete = nettokaltmiete * (1 + miete.mietsteigerung);
        kaltmieteWohnflaeche = kaltmieteWohnflaeche * (1 + miete.mietsteigerung);
        umlagefaehigKosten = umlagefaehigKosten * (1 + miete.kostensteigerung);
      }
      const warmmiete = nettokaltmiete + umlagefaehigKosten;

      const wertzuwachs = wertJahresanfang * miete.wertsteigerung;
      const wertJahresende = wertJahresanfang + wertzuwachs;

      const afaJahr = Math.min(miete.afaSatz * afaBasis, Math.max(afaBasis - afaKumuliert, 0));
      afaKumuliert += afaJahr;
      const afaMonat = afaJahr / 12;

      // Bewirtschaftungskosten (monatlich, ohne/mit Rücklagen) für dieses Jahr
      let bewOhneRuecklagenMonat;
      let instandhaltungRuecklageMonat;
      let mietausfallRuecklageMonat;
      if (y === 0) {
        bewOhneRuecklagenMonat = -(bewirtschaftungInsgesamt - eigeneInstandhaltungRuecklage - kalkulatorischerMietausfall);
        instandhaltungRuecklageMonat = -eigeneInstandhaltungRuecklage;
        mietausfallRuecklageMonat = -kalkulatorischerMietausfall;
      } else {
        bewOhneRuecklagenMonat = jahre[y - 1]._bewOhneRuecklagenMonat * (1 + miete.kostensteigerung);
        instandhaltungRuecklageMonat = jahre[y - 1]._instandhaltungRuecklageMonat * (1 + miete.kostensteigerung);
        mietausfallRuecklageMonat = -Number(miete.mietausfallPct) * warmmiete;
      }
      const bewirtschaftungMonatGesamt = bewOhneRuecklagenMonat + instandhaltungRuecklageMonat + mietausfallRuecklageMonat;

      // Zinsen / Tilgung aus den Darlehensplänen dieses Jahres
      const restschuldStart = sum(plaene.map((p) => p[y].balanceStart));
      const restschuldEnde = sum(plaene.map((p) => p[y].balanceEnde));
      const zinsenJahr = sum(plaene.map((p) => p[y].interest));
      const tilgungJahr = sum(plaene.map((p) => p[y].tilgung));
      const zinsenMonat = -zinsenJahr / 12;
      const tilgungMonat = -tilgungJahr / 12;

      const cashflowOperativ = warmmiete + bewirtschaftungMonatGesamt + zinsenMonat + tilgungMonat;

      // Steuer-Nebenrechnung
      const bewOhneRuecklagenFuerSteuer = bewirtschaftungMonatGesamt - instandhaltungRuecklageMonat - mietausfallRuecklageMonat;
      const zuVersteuernderCashflow = warmmiete + bewOhneRuecklagenFuerSteuer + zinsenMonat - afaMonat;
      const steuernMonat = steuer.grenzsteuersatz * zuVersteuernderCashflow;
      const cashflowNachSteuern = cashflowOperativ - steuernMonat;

      const kumulierterCashflowVorjahr = y === 0 ? 0 : jahre[y - 1].kumulierterCashflow;
      const kumulierterCashflow = kumulierterCashflowVorjahr + 12 * cashflowNachSteuern;
      const kumulierterCashflowInklEk = -eigenkapital + kumulierterCashflow;

      jahre.push({
        jahr: kaufjahr + y,
        nettokaltmiete,
        kaltmieteWohnflaeche,
        umlagefaehigKosten,
        warmmiete,
        wertJahresanfang,
        wertzuwachs,
        wertJahresende,
        afaMonat,
        bewirtschaftungMonatGesamt,
        restschuldStart,
        restschuldEnde,
        zinsenMonat,
        tilgungMonat,
        cashflowOperativ,
        bewOhneRuecklagenFuerSteuer,
        zuVersteuernderCashflow,
        steuersatz: steuer.grenzsteuersatz,
        steuernMonat,
        cashflowNachSteuern,
        kumulierterCashflow,
        kumulierterCashflowInklEk,
        _bewOhneRuecklagenMonat: bewOhneRuecklagenMonat,
        _instandhaltungRuecklageMonat: instandhaltungRuecklageMonat,
      });

      wertJahresanfang = wertJahresende;
    }

    const jahr0 = jahre[0];

    // --- Kennzahlen heute ----------------------------------------------------
    const nettokaltmieteProJahrHeute = 12 * nettokaltmieteEffektivHeute;
    const bruttomietrendite = kaufpreis ? nettokaltmieteProJahrHeute / kaufpreis : 0;
    const faktorHeute = nettokaltmieteProJahrHeute ? kaufpreis / nettokaltmieteProJahrHeute : null;
    const nettomietrendite = gesamtinvestitionskosten
      ? (nettokaltmieteProJahrHeute - 12 * nichtUmlagefaehigSumme) / gesamtinvestitionskosten
      : 0;

    const vermoegenszuwachsProJahr = 12 * (-jahr0.tilgungMonat + jahr0.cashflowNachSteuern) + jahr0.wertzuwachs;
    const vermoegenszuwachsOhneWertsteigerung = vermoegenszuwachsProJahr - jahr0.wertzuwachs;
    const eigenkapitalrenditeProJahr = eigenkapital > 0 ? vermoegenszuwachsProJahr / eigenkapital : null;
    const eigenkapitalrenditeOhneWertsteigerung = eigenkapital > 0 ? vermoegenszuwachsOhneWertsteigerung / eigenkapital : null;

    // --- Kennzahlen in der Zukunft --------------------------------------------
    const zieljahr = Number(ansicht.zieljahr) || kaufjahr;
    let zielIndex = zieljahr - kaufjahr;
    const zielIndexGueltig = zielIndex >= 0 && zielIndex < PROJECTION_YEARS;
    zielIndex = Math.min(Math.max(zielIndex, 0), PROJECTION_YEARS - 1);
    const jahreNachKauf = zieljahr - kaufjahr;
    const jz = jahre[zielIndex];

    // --- Profi-Kennzahlen: Break-Even ------------------------------------------
    const breakEvenNachSteuern = ersteJahrMitBedingung(jahre, kaufjahr, (r) => r.cashflowNachSteuern > 0);
    const breakEvenKumuliert = ersteJahrMitBedingung(jahre, kaufjahr, (r) => r.kumulierterCashflow > 0);
    const breakEvenKumuliertInklEk = ersteJahrMitBedingung(jahre, kaufjahr, (r) => r.kumulierterCashflowInklEk > 0);
    const kumulierterCashflowBeiBreakEven = breakEvenNachSteuern ? jahre[breakEvenNachSteuern.index].kumulierterCashflow : null;

    // --- Profi-Kennzahlen: Wertschätzung über Kaufpreisfaktor -------------------
    const nettokaltmieteProJahrZiel = 12 * jz.nettokaltmiete;
    const kaufpreisfaktor = Number(ansicht.kaufpreisfaktor) || 0;
    const wertUeberFaktor = nettokaltmieteProJahrZiel * kaufpreisfaktor;
    const wertUeberFaktorProQm = wohnflaeche ? wertUeberFaktor / wohnflaeche : 0;

    // --- Profi-Kennzahlen: Zinsänderungsrisiko -----------------------------------
    const monatlZinsenFuerCfNullNachSteuern = -(jz.zinsenMonat - jz.cashflowNachSteuern / (1 - jz.steuersatz));
    const zinssatzGewichtetZiel = jz.restschuldStart > 0 ? (monatlZinsenFuerCfNullNachSteuern * 12) / jz.restschuldStart : null;

    // --- Profi-Kennzahlen: Beleihungsreserve & Kontostand ------------------------
    const beleihungsreserve = jz.wertJahresende + jz.restschuldEnde; // restschuldEnde ist positiv, wird als Abzug behandelt
    const beleihungsreserveKorrekt = jz.wertJahresende - jz.restschuldEnde;
    const kontostand = -eigenkapital + jz.kumulierterCashflow;

    // --- Ampel-Farben ------------------------------------------------------------
    const cashflowSchwellen = {
      gruen: -jahr0.tilgungMonat > 0 ? -jahr0.tilgungMonat * -0.25 : jahr0.tilgungMonat / 4,
      gelb: jahr0.tilgungMonat / 2,
    };
    // Konfiguration-Formel: Grün = Tilgung/4, Gelb = Tilgung/2 (Tilgung ist hier negativ)
    const cfGruen = jahr0.tilgungMonat / 4;
    const cfGelb = jahr0.tilgungMonat / 2;

    const farben = {
      bruttomietrendite: ampel(bruttomietrendite, SCHWELLEN.bruttomietrendite.gruen, SCHWELLEN.bruttomietrendite.gelb),
      nettomietrendite: ampel(nettomietrendite, SCHWELLEN.nettomietrendite.gruen, SCHWELLEN.nettomietrendite.gelb),
      eigenkapitalrendite: ampel(
        eigenkapitalrenditeProJahr,
        SCHWELLEN.eigenkapitalrendite.gruen,
        SCHWELLEN.eigenkapitalrendite.gelb
      ),
      cashflowOperativ: ampel(jahr0.cashflowOperativ, cfGruen, cfGelb),
      cashflowNachSteuern: ampel(jahr0.cashflowNachSteuern, cfGruen, cfGelb),
    };

    return {
      kaufjahr,
      objekt: {
        kaufpreisProQm,
      },
      kaufpreis: {
        nebenkosten,
        nebenkostenPctSumme,
        nebenkostenSumme,
      },
      investitionen: {
        kostenSumme: investKostenSumme,
        wertsteigSumme: investWertsteigSumme,
        neuerWert,
        grenze15Pct,
      },
      gesamtinvestitionskosten,
      miete: {
        kaltmieteProQm,
        nettokaltmiete: nettokaltmieteHeute,
        nettokaltmieteEffektiv: nettokaltmieteEffektivHeute,
        warmmiete: warmmieteHeute,
        afaBasis,
        empfohleneInstandhaltungRuecklage,
      },
      bewirtschaftung: {
        umlagefaehigSumme,
        nichtUmlagefaehigSumme,
        bewirtschaftungPctNettokaltmiete,
        bewirtschaftungInsgesamt,
        hausgeldGesamt,
        eigeneInstandhaltungRuecklage,
        kalkulatorischerMietausfall,
        umlagefaehigDetailSumme,
        nichtUmlagefaehigDetailSumme,
      },
      finanzierung: {
        darlehen: darlehen.map((d, i) => ({
          ...d,
          kapitaldienstMonat: darlehenKapitaldienstMonat[i],
          jahrVolltilgung: jahrVolltilgung(i),
        })),
        darlehenssummeGesamt,
        eigenkapital,
        zinssatzGewichtet,
        tilgungGewichtet,
        kapitaldienstGesamtMonat,
      },
      heute: {
        vermoegenszuwachsProJahr,
        vermoegenszuwachsOhneWertsteigerung,
        nettokaltmieteProJahr: nettokaltmieteProJahrHeute,
        bruttomietrendite,
        faktor: faktorHeute,
        nettomietrendite,
        cashflow: jahr0,
        eigenkapitalrenditeProJahr,
        eigenkapitalrenditeOhneWertsteigerung,
      },
      zukunft: {
        zieljahr,
        jahreNachKauf,
        zielIndexGueltig,
        nettokaltmieteProJahr: nettokaltmieteProJahrZiel,
        proQmProMonat: wohnflaeche ? jz.kaltmieteWohnflaeche / wohnflaeche : 0,
        wertDerImmobilie: jz.wertJahresende,
        wertProQm: wohnflaeche ? jz.wertJahresende / wohnflaeche : 0,
        cashflow: jz,
        vermoegenszuwachsBisJahresende: {
          wert: jz.wertJahresende,
          restschuld: -jz.restschuldEnde,
          eigenkapitalEinsatz: -eigenkapital,
          kumulierterCashflow: jz.kumulierterCashflow,
          summe: jz.wertJahresende - jz.restschuldEnde - eigenkapital + jz.kumulierterCashflow,
        },
      },
      profi: {
        breakEven: {
          cashflowPositivAb: breakEvenNachSteuern ? breakEvenNachSteuern.jahr : null,
          kumulierterCashflowBeiBreakEven,
          kumuliertPositivAb: breakEvenKumuliert ? breakEvenKumuliert.jahr : null,
          kumuliertInklEkPositivAb: breakEvenKumuliertInklEk ? breakEvenKumuliertInklEk.jahr : null,
        },
        wertschaetzung: {
          nettokaltmieteProJahr: nettokaltmieteProJahrZiel,
          faktor: kaufpreisfaktor,
          wert: wertUeberFaktor,
          wertProQm: wertUeberFaktorProQm,
        },
        zinsaenderungsrisiko: {
          monatlZinsenFuerCfNull: monatlZinsenFuerCfNullNachSteuern,
          zinssatzGewichtet: zinssatzGewichtetZiel,
        },
        beleihungsreserve: {
          wert: jz.wertJahresende,
          restschuld: -jz.restschuldEnde,
          summe: beleihungsreserveKorrekt,
        },
        kontostand: {
          eigenkapitalEinsatz: -eigenkapital,
          kumulierterCashflow: jz.kumulierterCashflow,
          summe: kontostand,
        },
      },
      jahre,
      farben,
    };
  }

  return { defaultInput, compute, PROJECTION_YEARS };
});
