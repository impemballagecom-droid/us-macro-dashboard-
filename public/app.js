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
  dxy: "DXY (Dollar Index)",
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
        const srcTitle = val.source ? `${val.source} — ${val.frequency || ""}` : "";
        const statusBadge = val.release_status && val.release_status !== "unknown"
          ? `<span class="status-badge status-${val.release_status}">${val.release_status === "initial" ? "Initial" : "Révisé"}</span>`
          : "";
        return `<div class="row" title="${srcTitle}">
          <span class="label">${LABELS[key] || key}${statusBadge}</span>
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
    body.innerHTML = window.marked ? window.marked.parse(json.brief) : json.brief;
  } catch (e) {
    body.innerHTML = `<div class="muted">Erreur: ${e.message}</div>`;
  }
}

async function loadGex() {
  const body = document.getElementById("gex-body");
  body.innerHTML = '<div class="loading">Chargement... (calcul GEX, peut prendre quelques secondes)</div>';
  try {
    const res = await fetch("/api/options-gex");
    const json = await res.json();
    if (json.error) throw new Error(json.error);

    const cls = json.totalGexEstimate >= 0 ? "delta-up" : "delta-down";
    body.innerHTML = `
      <div class="row"><span class="label">Spot SPX</span><span class="value">${json.spot}</span></div>
      <div class="row"><span class="label">GEX total (estimé)</span><span class="value ${cls}">${json.totalGexEstimate.toLocaleString()}</span></div>
      <div class="row"><span class="label">Régime</span><span class="value">${json.regime}</span></div>
      <div class="row"><span class="label">Zero Gamma Level</span><span class="value">${json.zeroGammaLevel ? json.zeroGammaLevel.toFixed(0) : "N/A"}</span></div>
      <div class="muted" style="margin-top:8px;">${json.disclaimer}</div>
    `;
  } catch (e) {
    body.innerHTML = `<div class="muted">Erreur: ${e.message}</div>`;
  }
}

async function loadPolymarket() {
  const body = document.getElementById("polymarket-body");
  body.innerHTML = '<div class="loading">Chargement...</div>';
  try {
    const res = await fetch("/api/polymarket");
    const json = await res.json();
    if (json.error) throw new Error(json.error);

    if (!json.markets.length) {
      body.innerHTML = '<div class="muted">Aucun marché macro/Fed pertinent trouvé actuellement.</div>';
      return;
    }

    body.innerHTML = json.markets
      .map((m) => {
        const outcomesHtml = m.outcomes
          .map((o) => `<span>${o.outcome}: ${o.probability != null ? o.probability + "%" : "?"}</span>`)
          .join("");
        return `<div class="market-item">
          <div class="q">${m.question}</div>
          <div class="outcomes">${outcomesHtml}</div>
        </div>`;
      })
      .join("");
  } catch (e) {
    body.innerHTML = `<div class="muted">Erreur: ${e.message}</div>`;
  }
}

async function loadNews() {
  const body = document.getElementById("news-body");
  body.innerHTML = '<div class="loading">Chargement...</div>';
  try {
    const res = await fetch("/api/news-feed");
    const json = await res.json();
    if (json.error) throw new Error(json.error);

    if (!json.items.length) {
      body.innerHTML = '<div class="muted">Aucune actualité récupérée.</div>';
      return;
    }

    body.innerHTML = json.items
      .slice(0, 10)
      .map(
        (item) => `<div class="news-item">
          <a href="${item.link}" target="_blank" rel="noopener">${item.title}</a>
          <span class="src">${item.source}</span>
        </div>`
      )
      .join("");
  } catch (e) {
    body.innerHTML = `<div class="muted">Erreur: ${e.message}</div>`;
  }
}

// Chargement initial (sauf le brief, qui coûte une requête Claude — sur demande seulement)
loadFred();
loadEarnings();
loadCot();
loadGex();
loadPolymarket();
loadNews();
