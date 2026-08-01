// netlify/functions/fred-data.js
// Source: FRED API (Federal Reserve Bank of St Louis) — gratuit, illimité.
// Clé requise : FRED_API_KEY (variable d'environnement Netlify).
// Doc: https://fred.stlouisfed.org/docs/api/fred/

const fetch = require("node-fetch");

// Séries clés qui influencent le SP500 / ES / MES
const SERIES = {
  fedFundsRate: "DFF",        // Taux directeur effectif
  us2y: "DGS2",                // Rendement 2 ans
  us10y: "DGS10",              // Rendement 10 ans
  fedBalanceSheet: "WALCL",    // Bilan de la Fed (liquidité)
  reverseRepo: "RRPONTSYD",    // Reverse repo (liquidité court terme)
  cpi: "CPIAUCSL",             // Inflation CPI (headline)
  pce: "PCEPI",                // Inflation PCE (préférée par la Fed)
  unemployment: "UNRATE",      // Taux de chômage
  nfp: "PAYEMS",                // Non-Farm Payrolls
  dxy: "DTWEXBGS",             // Dollar Index (Trade Weighted, Broad)
};

// Métadonnées enrichies par série : source officielle, unité, fréquence de publication.
// Note: FRED ne fournit pas nativement un flag "initial vs révisé" (release_status) sur cet
// endpoint simple — le déterminer fiablement demanderait l'API "vintage" de FRED, plus lourde.
// On l'omet donc plutôt que d'inventer une valeur.
const METADATA = {
  fedFundsRate: { source: "Federal Reserve", unit: "%", frequency: "daily" },
  us2y: { source: "US Treasury / Federal Reserve", unit: "%", frequency: "daily" },
  us10y: { source: "US Treasury / Federal Reserve", unit: "%", frequency: "daily" },
  fedBalanceSheet: { source: "Federal Reserve (H.4.1)", unit: "M$", frequency: "weekly" },
  reverseRepo: { source: "Federal Reserve (NY Fed)", unit: "M$", frequency: "daily" },
  cpi: { source: "BLS", unit: "index (YoY implicite via delta)", frequency: "monthly" },
  pce: { source: "BEA", unit: "index (YoY implicite via delta)", frequency: "monthly" },
  unemployment: { source: "BLS", unit: "%", frequency: "monthly" },
  nfp: { source: "BLS", unit: "thousands (level)", frequency: "monthly" },
  dxy: { source: "Federal Reserve (H.10)", unit: "index", frequency: "daily" },
};

async function fetchSeries(seriesId, apiKey) {
  const url = `https://api.stlouisfed.org/fred/series/observations?series_id=${seriesId}&api_key=${apiKey}&file_type=json&sort_order=desc&limit=2`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`FRED error for ${seriesId}: ${res.status}`);
  const data = await res.json();
  const obs = (data.observations || []).filter((o) => o.value !== ".");
  const latest = obs[0] || null;
  const previous = obs[1] || null;
  return {
    latest: latest ? { date: latest.date, value: parseFloat(latest.value) } : null,
    previous: previous ? { date: previous.date, value: parseFloat(previous.value) } : null,
    delta:
      latest && previous ? parseFloat((parseFloat(latest.value) - parseFloat(previous.value)).toFixed(4)) : null,
    period: latest ? latest.date : null,
  };
}

async function fetchReleaseStatus(seriesId, apiKey) {
  // API "vintage" de FRED (ALFRED) : output_type=2 renvoie une ligne par (date, realtime_start),
  // c'est-à-dire une ligne à chaque fois que la valeur a été publiée ou révisée.
  // On regarde combien de vintages existent pour la date d'observation la plus récente.
  try {
    const url = `https://api.stlouisfed.org/fred/series/observations?series_id=${seriesId}&api_key=${apiKey}&file_type=json&sort_order=desc&limit=25&output_type=2`;
    const res = await fetch(url);
    if (!res.ok) return { release_status: "unknown" };
    const data = await res.json();
    const obs = (data.observations || []).filter((o) => o.value !== ".");
    if (!obs.length) return { release_status: "unknown" };

    const latestDate = obs[0].date;
    const vintagesForLatest = obs.filter((o) => o.date === latestDate);
    const revisionCount = vintagesForLatest.length - 1;

    return {
      release_status: revisionCount === 0 ? "initial" : "revised",
      revision_count: revisionCount,
    };
  } catch (e) {
    return { release_status: "unknown" };
  }
}

exports.handler = async function (event) {
  const apiKey = process.env.FRED_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "FRED_API_KEY manquante dans les variables d'environnement Netlify." }),
    };
  }

  // Permet de demander une seule série via ?series=us10y, sinon renvoie tout
  const requested = event.queryStringParameters && event.queryStringParameters.series;
  const targets = requested ? { [requested]: SERIES[requested] } : SERIES;

  try {
    const entries = await Promise.all(
      Object.entries(targets).map(async ([key, seriesId]) => {
        if (!seriesId) return [key, null];
        const result = await fetchSeries(seriesId, apiKey);
        const meta = METADATA[key] || {};

        // Le release_status n'a de sens que pour les publications mensuelles sujettes à révision
        // (CPI, PCE, chômage, NFP) — pas pour les taux/marchés qui sont des cotations continues.
        let statusInfo = {};
        if (meta.frequency === "monthly") {
          statusInfo = await fetchReleaseStatus(seriesId, apiKey);
        }

        return [key, { ...result, ...meta, ...statusInfo, indicator: key }];
      })
    );

    const payload = Object.fromEntries(entries);

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updatedAt: new Date().toISOString(), data: payload }),
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};
