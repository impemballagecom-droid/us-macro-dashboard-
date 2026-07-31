// netlify/functions/finnhub-earnings.js
// Source: Finnhub API (free tier) — calendrier earnings + surprises EPS.
// Clé requise : FINNHUB_API_KEY (variable d'environnement Netlify).
// Doc: https://finnhub.io/docs/api/earnings-calendar

const fetch = require("node-fetch");

// Les mega caps qui pèsent le plus lourd sur le SP500 (poids indiciel élevé).
// A ajuster/étendre si besoin.
const MEGA_CAPS = ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "AVGO", "TSLA", "BRK.B", "LLY"];

function todayISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

exports.handler = async function (event) {
  const apiKey = process.env.FINNHUB_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: "FINNHUB_API_KEY manquante dans les variables d'environnement Netlify." }),
    };
  }

  const from = (event.queryStringParameters && event.queryStringParameters.from) || todayISO(-1);
  const to = (event.queryStringParameters && event.queryStringParameters.to) || todayISO(14);

  try {
    const url = `https://finnhub.io/api/v1/calendar/earnings?from=${from}&to=${to}&token=${apiKey}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Finnhub error: ${res.status}`);
    const data = await res.json();

    const all = data.earningsCalendar || [];

    // On sépare les mega caps (impact indiciel fort) du reste
    const megaCapEvents = all.filter((e) => MEGA_CAPS.includes(e.symbol));
    const otherEvents = all.filter((e) => !MEGA_CAPS.includes(e.symbol));

    const enrich = (e) => ({
      symbol: e.symbol,
      date: e.date,
      hour: e.hour, // bmo (before market open) / amc (after market close) / dmh
      epsEstimate: e.epsEstimate,
      epsActual: e.epsActual,
      epsSurprisePercent:
        e.epsEstimate && e.epsActual != null
          ? parseFloat((((e.epsActual - e.epsEstimate) / Math.abs(e.epsEstimate)) * 100).toFixed(2))
          : null,
      revenueEstimate: e.revenueEstimate,
      revenueActual: e.revenueActual,
    });

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        updatedAt: new Date().toISOString(),
        range: { from, to },
        megaCapEvents: megaCapEvents.map(enrich),
        otherEvents: otherEvents.map(enrich),
      }),
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};
