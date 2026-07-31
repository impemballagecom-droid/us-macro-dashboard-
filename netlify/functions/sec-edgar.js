// netlify/functions/sec-edgar.js
// Source: SEC EDGAR (100% gratuit, illimité, pas de clé) — données brutes 10-Q/10-K/8-K en XBRL.
// La SEC exige un header User-Agent avec un contact valide.
// Usage: /api/sec-edgar?ticker=AAPL

const fetch = require("node-fetch");

const USER_AGENT = "us-macro-dashboard contact@example.com"; // remplace par un email valide

let tickerMapCache = null;

async function getTickerToCik() {
  if (tickerMapCache) return tickerMapCache;
  const res = await fetch("https://www.sec.gov/files/company_tickers.json", {
    headers: { "User-Agent": USER_AGENT },
  });
  const data = await res.json();
  const map = {};
  Object.values(data).forEach((entry) => {
    map[entry.ticker.toUpperCase()] = String(entry.cik_str).padStart(10, "0");
  });
  tickerMapCache = map;
  return map;
}

exports.handler = async function (event) {
  const ticker = (event.queryStringParameters && event.queryStringParameters.ticker || "").toUpperCase();
  if (!ticker) {
    return { statusCode: 400, body: JSON.stringify({ error: "Paramètre ?ticker= requis, ex: ?ticker=AAPL" }) };
  }

  try {
    const map = await getTickerToCik();
    const cik = map[ticker];
    if (!cik) {
      return { statusCode: 404, body: JSON.stringify({ error: `Ticker ${ticker} introuvable sur EDGAR.` }) };
    }

    const res = await fetch(`https://data.sec.gov/api/xbrl/companyfacts/CIK${cik}.json`, {
      headers: { "User-Agent": USER_AGENT },
    });
    if (!res.ok) throw new Error(`EDGAR error: ${res.status}`);
    const facts = await res.json();

    // On extrait quelques métriques clés si dispo (EPS dilué, revenus, résultat net)
    const usGaap = facts.facts && facts.facts["us-gaap"];
    const pick = (key) => {
      if (!usGaap || !usGaap[key]) return null;
      const units = usGaap[key].units;
      const unitKey = Object.keys(units)[0];
      const vals = units[unitKey];
      return vals[vals.length - 1]; // dernière valeur déposée
    };

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ticker,
        cik,
        updatedAt: new Date().toISOString(),
        latestEPS: pick("EarningsPerShareDiluted"),
        latestRevenue: pick("Revenues") || pick("RevenueFromContractWithCustomerExcludingAssessedTax"),
        latestNetIncome: pick("NetIncomeLoss"),
      }),
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};
