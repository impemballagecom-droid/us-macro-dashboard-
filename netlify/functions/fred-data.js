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
  };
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
        return [key, result];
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
