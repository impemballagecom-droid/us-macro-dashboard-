// netlify/functions/polymarket.js
// Source: Polymarket Gamma API — publique, gratuite, sans clé.
// Doc: https://docs.polymarket.com/
// On récupère les marchés actifs les plus liquides et on filtre sur des mots-clés macro/marché.

const fetch = require("node-fetch");

const KEYWORDS = [
  "fed", "rate", "recession", "inflation", "s&p", "stock market", "tariff",
  "trump", "shutdown", "jobs report", "cpi", "interest rate", "fomc",
];

exports.handler = async function () {
  try {
    const url =
      "https://gamma-api.polymarket.com/markets?active=true&closed=false&limit=100&order=volume24hr&ascending=false";
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Polymarket error: ${res.status}`);
    const markets = await res.json();

    const relevant = markets
      .filter((m) => {
        const q = (m.question || "").toLowerCase();
        return KEYWORDS.some((k) => q.includes(k));
      })
      .slice(0, 8)
      .map((m) => {
        let outcomes = [];
        let prices = [];
        try {
          outcomes = JSON.parse(m.outcomes || "[]");
          prices = JSON.parse(m.outcomePrices || "[]");
        } catch (e) {
          // ignore parse errors, leave empty
        }
        const probPairs = outcomes.map((o, i) => ({
          outcome: o,
          probability: prices[i] ? Math.round(parseFloat(prices[i]) * 100) : null,
        }));

        return {
          question: m.question,
          volume24hr: m.volume24hr ? Math.round(parseFloat(m.volume24hr)) : null,
          endDate: m.endDate,
          outcomes: probPairs,
        };
      });

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updatedAt: new Date().toISOString(), markets: relevant }),
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};
