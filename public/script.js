// ReInvest – Frontend-Logik
// Bindet die Eingabefelder an das Datenmodell, berechnet live über calc.js
// und speichert/lädt Objekte über die REST-API in server.js.
(function () {
  "use strict";

  const form = document.getElementById("calc-form");
  const viewList = document.getElementById("view-list");
  const viewForm = document.getElementById("view-form");
  const objectListEl = document.getElementById("object-list");
  const objectListEmpty = document.getElementById("object-list-empty");
  const objectNameInput = document.getElementById("object-name");
  const saveHint = document.getElementById("save-hint");
  const btnDelete = document.getElementById("btn-delete");
  const btnReport = document.getElementById("btn-report");
  const investRowsContainer = document.getElementById("invest-rows");
  const investRowTemplate = document.getElementById("invest-row-template");
  const zukunftWarning = document.getElementById("zukunft-warning");

  let currentObjectId = null;
  let currentData = null;

  // ---------------------------------------------------------------------
  // Pfad-Hilfsfunktionen (unterstützen "a.b.0.c" für verschachtelte Arrays)
  // ---------------------------------------------------------------------
  function getPath(obj, path) {
    return path.split(".").reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
  }

  function setPath(obj, path, value) {
    const keys = path.split(".");
    let node = obj;
    for (let i = 0; i < keys.length - 1; i++) {
      node = node[keys[i]];
      if (node === undefined) return; // Pfad existiert nicht im Datenmodell -> ignorieren
    }
    node[keys[keys.length - 1]] = value;
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function mergeDeep(target, source) {
    if (Array.isArray(target)) {
      if (!Array.isArray(source)) return target;
      return target.map((item, i) => (source[i] !== undefined ? mergeDeep(item, source[i]) : item));
    }
    if (target && typeof target === "object") {
      const result = { ...target };
      if (source && typeof source === "object") {
        Object.keys(target).forEach((key) => {
          if (source[key] !== undefined) result[key] = mergeDeep(target[key], source[key]);
        });
      }
      return result;
    }
    return source !== undefined ? source : target;
  }

  // ---------------------------------------------------------------------
  // Eingabefelder <-> Datenmodell
  // ---------------------------------------------------------------------
  function parseInputValue(inputEl) {
    const type = inputEl.dataset.type;
    if (type === "percent") {
      const v = parseFloat(inputEl.value);
      return Number.isNaN(v) ? 0 : v / 100;
    }
    if (type === "number") {
      const v = parseFloat(inputEl.value);
      return Number.isNaN(v) ? 0 : v;
    }
    return inputEl.value; // text, date, select
  }

  function setInputValue(inputEl, value) {
    const type = inputEl.dataset.type;
    if (type === "percent") {
      inputEl.value = value === null || value === undefined ? "" : round(value * 100, 4);
    } else if (type === "number") {
      inputEl.value = value === null || value === undefined ? "" : value;
    } else {
      inputEl.value = value === null || value === undefined ? "" : value;
    }
  }

  function round(v, decimals) {
    const f = Math.pow(10, decimals);
    return Math.round(v * f) / f;
  }

  function populateForm(data) {
    form.querySelectorAll("[name]").forEach((el) => {
      const val = getPath(data, el.name);
      setInputValue(el, val);
    });
  }

  function collectFieldChange(el) {
    const value = parseInputValue(el);
    setPath(currentData, el.name, value);
  }

  // ---------------------------------------------------------------------
  // Investitions-Zeilen dynamisch erzeugen (4 Zeilen)
  // ---------------------------------------------------------------------
  function buildInvestRows(data) {
    investRowsContainer.querySelectorAll(".invest-row:not(.invest-header)").forEach((r) => r.remove());
    data.investitionen.forEach((item, i) => {
      const frag = investRowTemplate.content.cloneNode(true);
      const row = frag.querySelector(".invest-row");
      const [wasEl, kostenEl, steuerlichEl, wertsteigEl] = row.querySelectorAll("input, select");
      wasEl.name = `investitionen.${i}.was`;
      kostenEl.name = `investitionen.${i}.kosten`;
      steuerlichEl.name = `investitionen.${i}.steuerlich`;
      wertsteigEl.name = `investitionen.${i}.wertsteig`;
      wasEl.value = item.was;
      kostenEl.value = item.kosten;
      steuerlichEl.value = item.steuerlich;
      wertsteigEl.value = item.wertsteig;
      investRowsContainer.appendChild(row);
    });
  }

  // ---------------------------------------------------------------------
  // Formatierung & Ausgabe
  // ---------------------------------------------------------------------
  const fmtCurrency0 = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
  const fmtCurrency2 = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR", maximumFractionDigits: 2 });
  const fmtPercent1 = new Intl.NumberFormat("de-DE", { style: "percent", maximumFractionDigits: 1 });
  const fmtPercent2 = new Intl.NumberFormat("de-DE", { style: "percent", maximumFractionDigits: 2 });
  const fmtFactor = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });
  const fmtInt = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });

  function formatValue(value, fmt) {
    if (value === null || value === undefined || Number.isNaN(value) || value === "-") return "–";
    switch (fmt) {
      case "currency":
        return fmtCurrency0.format(value);
      case "currency2":
        return fmtCurrency2.format(value);
      case "percent":
        return fmtPercent1.format(value);
      case "percent2":
        return fmtPercent2.format(value);
      case "factor":
        return fmtFactor.format(value) + "x";
      case "year":
        return String(Math.round(value));
      case "int":
        return fmtInt.format(value);
      default:
        return String(value);
    }
  }

  function renderOutputs(result) {
    form.querySelectorAll("output[data-out]").forEach((el) => {
      let value = getPath(result, el.dataset.out);
      if (el.dataset.negate === "true" && typeof value === "number") value = -value;
      el.textContent = formatValue(value, el.dataset.fmt);

      const ampelKey = el.dataset.ampel;
      el.classList.remove("ampel-gruen", "ampel-gelb", "ampel-rot");
      if (ampelKey && result.farben && result.farben[ampelKey]) {
        const farbe = result.farben[ampelKey];
        if (farbe !== "neutral") el.classList.add("ampel-" + farbe);
      }
    });

    zukunftWarning.hidden = !!result.zukunft.zielIndexGueltig;
  }

  function recalcAndRender() {
    const result = ReInvestCalc.compute(currentData);
    renderOutputs(result);
  }

  // ---------------------------------------------------------------------
  // Live-Neuberechnung bei jeder Eingabe (Delegation)
  // ---------------------------------------------------------------------
  form.addEventListener("input", (e) => {
    const el = e.target;
    if (!el.name) return;
    collectFieldChange(el);
    recalcAndRender();
  });

  // ---------------------------------------------------------------------
  // Ansichten wechseln
  // ---------------------------------------------------------------------
  function showListView() {
    viewForm.hidden = true;
    viewList.hidden = false;
    loadObjectList();
  }

  function showFormView() {
    viewList.hidden = true;
    viewForm.hidden = false;
  }

  function openNewObject() {
    currentObjectId = null;
    currentData = ReInvestCalc.defaultInput();
    objectNameInput.value = "";
    saveHint.textContent = "";
    btnDelete.hidden = true;
    buildInvestRows(currentData);
    populateForm(currentData);
    recalcAndRender();
    showFormView();
  }

  async function openObject(id) {
    const res = await fetch(`/api/objects/${id}`);
    if (!res.ok) return;
    const obj = await res.json();
    currentObjectId = obj.id;
    currentData = mergeDeep(ReInvestCalc.defaultInput(), obj.data);
    objectNameInput.value = obj.name;
    saveHint.textContent = "";
    btnDelete.hidden = false;
    buildInvestRows(currentData);
    populateForm(currentData);
    recalcAndRender();
    showFormView();
  }

  // ---------------------------------------------------------------------
  // REST-API: Liste, Speichern, Löschen
  // ---------------------------------------------------------------------
  async function loadObjectList() {
    const res = await fetch("/api/objects");
    const items = await res.json();
    objectListEl.innerHTML = "";
    objectListEmpty.hidden = items.length > 0;
    items.forEach((item) => {
      const card = document.createElement("div");
      card.className = "object-card";
      const updated = new Date(item.updated_at);
      card.innerHTML = `
        <h3>${escapeHtml(item.name)}</h3>
        <p class="object-meta">Zuletzt bearbeitet: ${updated.toLocaleDateString("de-DE")} ${updated.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</p>
      `;
      card.addEventListener("click", () => openObject(item.id));
      objectListEl.appendChild(card);
    });
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  async function saveCurrentObject() {
    const name = objectNameInput.value.trim() || currentData.objekt.adresse || currentData.objekt.kuerzel || "Unbenanntes Objekt";
    const payload = { name, data: currentData };

    let res;
    if (currentObjectId) {
      res = await fetch(`/api/objects/${currentObjectId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } else {
      res = await fetch("/api/objects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    }

    if (!res.ok) {
      saveHint.textContent = "Fehler beim Speichern.";
      saveHint.style.color = "var(--red)";
      return;
    }
    const obj = await res.json();
    currentObjectId = obj.id;
    objectNameInput.value = obj.name;
    btnDelete.hidden = false;
    saveHint.style.color = "var(--green)";
    saveHint.textContent = `Gespeichert um ${new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`;
  }

  // ---------------------------------------------------------------------
  // PDF-Bericht herunterladen
  // ---------------------------------------------------------------------
  async function downloadReport() {
    const name = objectNameInput.value.trim() || currentData.objekt.adresse || currentData.objekt.kuerzel || "ReInvest-Bericht";
    const originalLabel = btnReport.textContent;
    btnReport.disabled = true;
    btnReport.textContent = "Erstelle PDF …";
    saveHint.textContent = "";

    try {
      const res = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, data: currentData }),
      });
      if (!res.ok) throw new Error("PDF konnte nicht erstellt werden");

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${name}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      saveHint.style.color = "var(--red)";
      saveHint.textContent = "Fehler beim Erstellen des PDF-Berichts.";
    } finally {
      btnReport.disabled = false;
      btnReport.textContent = originalLabel;
    }
  }

  async function deleteCurrentObject() {
    if (!currentObjectId) return;
    if (!confirm("Dieses Objekt wirklich löschen?")) return;
    await fetch(`/api/objects/${currentObjectId}`, { method: "DELETE" });
    showListView();
  }

  // ---------------------------------------------------------------------
  // Hell-/Dunkelmodus
  // ---------------------------------------------------------------------
  const themeToggle = document.getElementById("theme-toggle");
  themeToggle.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme") === "light" ? "light" : "dark";
    const next = current === "light" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("reinvest-theme", next);
  });

  // ---------------------------------------------------------------------
  // Event-Listener UI
  // ---------------------------------------------------------------------
  document.getElementById("btn-new-object").addEventListener("click", openNewObject);
  document.getElementById("btn-back").addEventListener("click", showListView);
  document.getElementById("btn-save").addEventListener("click", saveCurrentObject);
  btnDelete.addEventListener("click", deleteCurrentObject);
  btnReport.addEventListener("click", downloadReport);

  // ---------------------------------------------------------------------
  // Start
  // ---------------------------------------------------------------------
  showListView();
})();
