// app.js — logique du dashboard, appelle les Netlify functions sous /api/*

function tick() {
  const el = document.getElementById("clock");
  if (el) el.textContent = new Date().toLocaleTimeString("fr-FR", { hour12: false });
}
setInterval(tick, 1000);
tick();

const LABELS = {
  fedFundsRate: "Fed Funds Rate",
  us2y: "US 2Y Yield",
  us10y: "US 10Y Yield",
  fedBalanceSheet: "Bilan Fed (M$)",
  reverseRepo: "Reverse Repo (M$)",
  cpi: "CPI",
  pce: "PCE",
  unemployment: "Taux chômage",
  nfp: "Non-Farm Payrolls",
};

function deltaClass(delta) {
  if (delta == null) return "";
  return delta > 0 ? "delta-up" : delta < 0 ? "delta-down" : "";
}

async function loadFred() {
  const body = document.getElementById("fred-body");
  body.innerHTML = '<div class="loading">Chargement...</div>';
  try {
    const res = await fetch("/api/fred-data");
    const json = await res.json();
    if (json.error) throw new Error(json.error);

    body.innerHTML = Object.entries(json.data)
      .map(([key, val]) => {
        if (!val || !val.latest) return "";
        const d = val.delta;
        const arrow = d > 0 ? "▲" : d < 0 ? "▼" : "—";
        return `<div class="row">
          <span class="label">${LABELS[key] || key}</span>
          <span class="value">${val.latest.value} <span class="${deltaClass(d)}">${arrow} ${d ?? ""}</span></span>
        </div>`;
      })
      .join("");
  } catch (e) {
    body.innerHTML = `<div class="muted">Erreur: ${e.message}</div>`;
  }
}

async function loadEarnings() {
  const body = document.getElementById("earnings-body");
  body.innerHTML = '<div class="loading">Chargement...</div>';
  try {
    const res = await fetch("/api/finnhub-earnings");
    const json = await res.json();
    if (json.error) throw new Error(json.error);

    if (!json.megaCapEvents.length) {
      body.innerHTML = '<div class="muted">Aucun earnings mega cap dans les 14 prochains jours.</div>';
      return;
    }

    body.innerHTML = json.megaCapEvents
      .map((e) => {
        const surprise = e.epsSurprisePercent;
        const cls = surprise > 0 ? "delta-up" : surprise < 0 ? "delta-down" : "";
        return `<div class="row">
          <span class="label">${e.symbol} — ${e.date} (${e.hour || "?"})</span>
          <span class="value ${cls}">${surprise != null ? surprise + "%" : "à venir"}</span>
        </div>`;
      })
      .join("");
  } catch (e) {
    body.innerHTML = `<div class="muted">Erreur: ${e.message}</div>`;
  }
}

async function loadCot() {
  const body = document.getElementById("cot-body");
  body.innerHTML = '<div class="loading">Chargement...</div>';
  try {
    const res = await fetch("/api/cftc-cot");
    const json = await res.json();
    if (json.error) throw new Error(json.error);

    if (!json.history.length) {
      body.innerHTML = '<div class="muted">Aucune donnée COT trouvée.</div>';
      return;
    }

    body.innerHTML = json.history
      .slice(0, 4)
      .map((h) => {
        const cls = h.nonCommercialNet > 0 ? "delta-up" : "delta-down";
        return `<div class="row">
          <span class="label">${h.date}</span>
          <span class="value ${cls}">Net spéc: ${h.nonCommercialNet.toLocaleString()}</span>
        </div>`;
      })
      .join("");
  } catch (e) {
    body.innerHTML = `<div class="muted">Erreur: ${e.message}</div>`;
  }
}

async function loadBrief() {
  const body = document.getElementById("brief-body");
  body.innerHTML = '<div class="loading">Génération du brief en cours (peut prendre 10-20s)...</div>';
  try {
    const res = await fetch("/api/daily-brief");
    const json = await res.json();
    if (json.error) throw new Error(json.error);
    body.textContent = json.brief;
  } catch (e) {
    body.innerHTML = `<div class="muted">Erreur: ${e.message}</div>`;
  }
}

// Chargement initial (sauf le brief, qui coûte une requête Claude — sur demande seulement)
loadFred();
loadEarnings();
loadCot();
