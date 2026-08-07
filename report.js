// ReInvest – PDF-Bericht
// Erstellt aus den Eingaben + Berechnungsergebnissen eines Objekts einen
// kompakten, bank-tauglichen PDF-Bericht (auf das Wesentliche reduziert).
const PDFDocument = require("pdfkit");

const COLORS = {
  text: "#10131a",
  muted: "#6b7280",
  accent: "#155efc",
  border: "#e4e8f0",
  cardBg: "#f7f9fc",
  green: "#0f9d58",
  greenBg: "#e6f5ec",
  yellow: "#b45309",
  yellowBg: "#faf0e2",
  red: "#d92d20",
  redBg: "#fbe9e7",
};

const fmtCurrency0 = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const fmtPercent1 = new Intl.NumberFormat("de-DE", { style: "percent", maximumFractionDigits: 1 });
const fmtDate = new Intl.DateTimeFormat("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });

function money(v) {
  return v === null || v === undefined || Number.isNaN(v) ? "–" : fmtCurrency0.format(v);
}
function pct(v) {
  return v === null || v === undefined || Number.isNaN(v) ? "n/a" : fmtPercent1.format(v);
}
function jahr(v) {
  return v === null || v === undefined ? "–" : String(Math.round(v));
}
function ampelColors(farbe) {
  if (farbe === "gruen") return { fg: COLORS.green, bg: COLORS.greenBg };
  if (farbe === "gelb") return { fg: COLORS.yellow, bg: COLORS.yellowBg };
  if (farbe === "rot") return { fg: COLORS.red, bg: COLORS.redBg };
  return { fg: COLORS.text, bg: COLORS.cardBg };
}

const DARLEHEN_LABELS = ["Darlehen I", "Darlehen II", "Darlehen III", "Darlehen IV"];

/**
 * Streamt einen PDF-Bericht direkt in die HTTP-Response.
 * Wichtig für die Layout-Stabilität: Es wird fast ausschließlich mit
 * PDFKits normalem Textfluss gearbeitet (kein explizites y), damit die
 * eingebaute automatische Seitenumbruch-Logik zuverlässig funktioniert.
 * Absolute Positionierung wird nur für die Kennzahlen-Kacheln benutzt,
 * und dafür vorher per ensureSpace() geprüft, ob genug Platz da ist.
 *
 * @param {import('express').Response} res
 * @param {string} name
 * @param {object} input   – Rohdaten (aus dem Formular)
 * @param {object} result  – Ergebnis von calc.js `compute(input)`
 * @param {object} [sections] – welche Abschnitte gedruckt werden sollen
 *   (objektdaten, kennzahlenHeute, finanzierung, cashflowHeute,
 *   prognoseZieljahr, breakEven); fehlende Keys gelten als aktiviert.
 */
function generateReport(res, name, input, result, sections = {}) {
  const show = (key) => sections[key] !== false;
  // bufferPages: true hält alle Seiten im Speicher, bis wir am Ende explizit
  // fertig sind. Das brauchen wir, weil PDFKit bei langen Inhalten (z. B.
  // vielen Darlehen) selbstständig und unvorhersehbar neue Seiten einfügt –
  // Fußzeilen zeichnen wir deshalb NICHT während des Schreibens, sondern
  // erst ganz am Ende in einem zweiten Durchgang über alle Seiten. So bleibt
  // die Seitenzählung immer korrekt, unabhängig davon, wo genau umbrochen wird.
  const doc = new PDFDocument({ size: "A4", margins: { top: 56, bottom: 56, left: 50, right: 50 }, bufferPages: true });
  doc.pipe(res);

  const pageWidth = doc.page.width - doc.page.margins.left - doc.page.margins.right;
  const pageBottom = () => doc.page.height - doc.page.margins.bottom;

  // Vor Elementen mit fester Höhe (z. B. der Kennzahlen-Kachel-Grid) prüfen,
  // ob noch genug Platz auf der Seite ist – sonst manuell umbrechen.
  function ensureSpace(height) {
    if (doc.y + height > pageBottom()) doc.addPage();
  }

  function drawFooter(pageNum, totalPages) {
    // Trick: Bottom-Margin kurz auf 0 setzen. Sonst wertet PDFKit Text
    // unterhalb der Marge fälschlich als Überlauf und fügt Extra-Seiten ein.
    const bottomMargin = doc.page.margins.bottom;
    doc.page.margins.bottom = 0;
    const y = doc.page.height - 36;
    doc
      .font("Helvetica")
      .fontSize(8)
      .fillColor(COLORS.muted)
      .text(`Seite ${pageNum} von ${totalPages}`, doc.page.margins.left, y, {
        width: pageWidth,
        align: "right",
        lineBreak: false,
      });
    doc.page.margins.bottom = bottomMargin;
  }

  function sectionTitle(title) {
    doc.moveDown(0.9);
    ensureSpace(30);
    doc.x = doc.page.margins.left;
    doc.font("Helvetica-Bold").fontSize(13).fillColor(COLORS.accent).text(title, { width: pageWidth });
    doc.moveDown(0.25);
    doc.x = doc.page.margins.left;
    const y = doc.y;
    doc
      .moveTo(doc.page.margins.left, y)
      .lineTo(doc.page.width - doc.page.margins.right, y)
      .strokeColor(COLORS.border)
      .lineWidth(1)
      .stroke();
    doc.moveDown(0.5);
  }

  // Eine Label/Wert-Zeile im normalen Textfluss (kein explizites y!) –
  // dadurch greift PDFKits eigene, zuverlässige Seitenumbruch-Erkennung.
  function kv(label, value, opts = {}) {
    doc.x = doc.page.margins.left;
    doc.font("Helvetica").fontSize(10).fillColor(COLORS.muted).text(label, { continued: true, width: pageWidth });
    doc
      .font(opts.bold ? "Helvetica-Bold" : "Helvetica")
      .fontSize(10)
      .fillColor(opts.color || COLORS.text)
      .text(value, { align: "right" });
    doc.moveDown(0.35);
  }

  function subLabel(text) {
    doc.moveDown(0.2);
    doc.x = doc.page.margins.left;
    doc.font("Helvetica-Bold").fontSize(9.5).fillColor(COLORS.text).text(text, { width: pageWidth });
    doc.moveDown(0.1);
  }

  function kpiGrid(items) {
    const cols = 3;
    const gap = 12;
    const cardW = (pageWidth - gap * (cols - 1)) / cols;
    const cardH = 58;
    const rows = Math.ceil(items.length / cols);
    ensureSpace(rows * (cardH + gap));

    const startX = doc.page.margins.left;
    const startY = doc.y;
    items.forEach((item, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = startX + col * (cardW + gap);
      const y = startY + row * (cardH + gap);
      const { fg, bg } = ampelColors(item.farbe);
      doc.roundedRect(x, y, cardW, cardH, 6).fill(bg);
      doc
        .font("Helvetica")
        .fontSize(7.5)
        .fillColor(COLORS.muted)
        .text(item.label.toUpperCase(), x + 10, y + 9, { width: cardW - 20, lineBreak: false });
      doc
        .font("Helvetica-Bold")
        .fontSize(16)
        .fillColor(fg)
        .text(item.value, x + 10, y + 24, { width: cardW - 20, lineBreak: false });
    });
    doc.x = startX;
    doc.y = startY + rows * (cardH + gap);
  }

  // ======================= SEITE 1 =======================
  doc.font("Helvetica-Bold").fontSize(20).fillColor(COLORS.text).text("Investitionsbericht");
  doc.font("Helvetica").fontSize(9.5).fillColor(COLORS.muted).text(`Erstellt mit ReInvest am ${fmtDate.format(new Date())}`);
  doc.moveDown(0.7);
  doc.font("Helvetica-Bold").fontSize(15).fillColor(COLORS.text).text(name || input.objekt.adresse || "Objekt");
  if (input.objekt.adresse && input.objekt.adresse !== name) {
    doc.font("Helvetica").fontSize(10).fillColor(COLORS.muted).text(input.objekt.adresse);
  }

  if (show("objektdaten")) {
    sectionTitle("Objektdaten");
    kv("Adresse", input.objekt.adresse || "–");
    kv("Kaufdatum", input.objekt.kaufdatum ? fmtDate.format(new Date(input.objekt.kaufdatum)) : "–");
    kv("Wohnfläche", `${input.objekt.wohnflaeche} m²`);
    kv("Kaufpreis", money(input.kaufpreis.betrag));
    kv("Kaufpreis pro m²", money(result.objekt.kaufpreisProQm));
    kv("Kaufnebenkosten", `${money(result.kaufpreis.nebenkostenSumme)}  (${pct(result.kaufpreis.nebenkostenPctSumme)})`);
    kv("Gesamtinvestitionskosten", money(result.gesamtinvestitionskosten), { bold: true });
  }

  if (show("kennzahlenHeute")) {
    sectionTitle("Kennzahlen auf einen Blick");
    kpiGrid([
      { label: "Bruttomietrendite", value: pct(result.heute.bruttomietrendite), farbe: result.farben.bruttomietrendite },
      { label: "Nettomietrendite", value: pct(result.heute.nettomietrendite), farbe: result.farben.nettomietrendite },
      {
        label: "Eigenkapitalrendite p.a.",
        value: pct(result.heute.eigenkapitalrenditeProJahr),
        farbe: result.farben.eigenkapitalrendite,
      },
      {
        label: "Cashflow operativ / Monat",
        value: money(result.heute.cashflow.cashflowOperativ),
        farbe: result.farben.cashflowOperativ,
      },
      {
        label: "Cashflow n. Steuern / Monat",
        value: money(result.heute.cashflow.cashflowNachSteuern),
        farbe: result.farben.cashflowNachSteuern,
      },
      { label: "Vermögenszuwachs p.a.", value: money(result.heute.vermoegenszuwachsProJahr), farbe: null },
    ]);
    doc.moveDown(1.1);
  }

  if (show("finanzierung")) {
    sectionTitle("Finanzierung");
    kv("Darlehenssumme gesamt", money(result.finanzierung.darlehenssummeGesamt));
    kv("Eigenkapital", money(result.finanzierung.eigenkapital));
    kv("Zinssatz gewichtet", pct(result.finanzierung.zinssatzGewichtet));
    kv("Anfängliche Tilgung gewichtet", pct(result.finanzierung.tilgungGewichtet));
    kv("Kapitaldienst pro Monat", money(result.finanzierung.kapitaldienstGesamtMonat), { bold: true });

    result.finanzierung.darlehen.forEach((d, i) => {
      if (d.betrag > 0) {
        subLabel(DARLEHEN_LABELS[i]);
        kv("Darlehenssumme", money(d.betrag));
        kv("Zins / anfängliche Tilgung", `${pct(d.zins)} / ${pct(d.tilgung)}`);
        kv("Kapitaldienst pro Monat", money(d.kapitaldienstMonat));
        kv("Jahr der Volltilgung", jahr(d.jahrVolltilgung));
      }
    });
  }

  const seite2Aktiv = show("cashflowHeute") || show("prognoseZieljahr") || show("breakEven");
  if (seite2Aktiv) doc.addPage();

  // ======================= SEITE 2 =======================
  if (show("cashflowHeute")) {
    sectionTitle("Cashflow-Rechnung heute (pro Monat)");
    kv("Warmmiete", money(result.heute.cashflow.warmmiete));
    kv("- Bewirtschaftungskosten", money(result.heute.cashflow.bewirtschaftungMonatGesamt));
    kv("- Zinsen", money(result.heute.cashflow.zinsenMonat));
    kv("- Tilgung", money(result.heute.cashflow.tilgungMonat));
    kv("= Cashflow operativ", money(result.heute.cashflow.cashflowOperativ), { bold: true });
    kv("- Steuern", money(-result.heute.cashflow.steuernMonat));
    kv("= Cashflow nach Steuern", money(result.heute.cashflow.cashflowNachSteuern), { bold: true, color: COLORS.accent });
  }

  if (show("prognoseZieljahr")) {
    sectionTitle(`Prognose zum Jahr ${jahr(result.zukunft.zieljahr)} (${result.zukunft.jahreNachKauf} Jahre nach Kauf)`);
    kv("Nettokaltmiete pro Jahr", money(result.zukunft.nettokaltmieteProJahr));
    kv("Wert der Immobilie", money(result.zukunft.wertDerImmobilie));
    kv("Cashflow operativ / Monat", money(result.zukunft.cashflow.cashflowOperativ));
    kv("Cashflow nach Steuern / Monat", money(result.zukunft.cashflow.cashflowNachSteuern));
    kv("Vermögenszuwachs bis Jahresende", money(result.zukunft.vermoegenszuwachsBisJahresende.summe), { bold: true });
  }

  if (show("breakEven")) {
    sectionTitle("Break-Even");
    kv("Cashflow nach Steuern erstmals positiv", jahr(result.profi.breakEven.cashflowPositivAb));
    kv("Kumulierter Cashflow erstmals positiv", jahr(result.profi.breakEven.kumuliertPositivAb));
    kv("Kum. Cashflow inkl. Eigenkapital erstmals positiv", jahr(result.profi.breakEven.kumuliertInklEkPositivAb));
  }

  // Jetzt alle tatsächlich entstandenen Seiten durchgehen und die Fußzeile
  // mit korrekter Seitenzahl aufbringen (siehe Kommentar oben bei bufferPages).
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    drawFooter(i + 1, range.count);
  }

  doc.end();
}

module.exports = { generateReport };
