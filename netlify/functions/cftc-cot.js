// netlify/functions/cftc-cot.js
// Source: CFTC Commitment of Traders (Socrata Open Data API) — gratuit, sans clé.
// Dataset "Financial Futures Combined": https://publicreporting.cftc.gov/Financial-Instruments/Commitments-of-Traders-Financial-Futures-Combined/jun7-fc8e
// Publié chaque vendredi (données arrêtées au mardi précédent).

const fetch = require("node-fetch");

const DATASET_URL = "https://publicreporting.cftc.gov/resource/jun7-fc8e.json";
const MARKET_NAME = "E-MINI S&P 500"; // filtre sur le nom du contrat

exports.handler = async function () {
  try {
    const query = `$where=market_and_exchange_names like '%25${encodeURIComponent(
      MARKET_NAME
    )}%25'&$order=report_date_as_yyyy_mm_dd DESC&$limit=8`;
    const url = `${DATASET_URL}?${query}`;

    const res = await fetch(url, { headers: { Accept: "application/json" } });
    if (!res.ok) throw new Error(`CFTC error: ${res.status}`);
    const rows = await res.json();

    const parsed = rows.map((r) => ({
      date: r.report_date_as_yyyy_mm_dd,
      market: r.market_and_exchange_names,
      // "Non-commercial" = spéculateurs / gros fonds (le plus suivi pour le sentiment)
      nonCommercialLong: parseFloat(r.noncomm_positions_long_all || 0),
      nonCommercialShort: parseFloat(r.noncomm_positions_short_all || 0),
      nonCommercialNet:
        parseFloat(r.noncomm_positions_long_all || 0) - parseFloat(r.noncomm_positions_short_all || 0),
      // "Commercial" = hedgers institutionnels
      commercialLong: parseFloat(r.comm_positions_long_all || 0),
      commercialShort: parseFloat(r.comm_positions_short_all || 0),
      openInterest: parseFloat(r.open_interest_all || 0),
    }));

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updatedAt: new Date().toISOString(), market: MARKET_NAME, history: parsed }),
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};
