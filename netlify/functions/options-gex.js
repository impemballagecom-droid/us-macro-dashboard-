// netlify/functions/options-gex.js
// Source: CBOE delayed quotes (endpoint public utilisé par le site CBOE lui-même, gratuit, sans clé).
// ATTENTION: le GEX ici est une ESTIMATION calculée nous-mêmes via Black-Scholes,
// pas une donnée officielle "Gamma Exposure" comme fournie par des services payants
// (SqueezeMetrics, SpotGamma). Traiter comme indicatif, pas comme vérité de marché.
// Usage: /api/options-gex

const fetch = require("node-fetch");

const CBOE_URL = "https://cdn.cboe.com/api/global/delayed_quotes/options/_SPX.json";
const RISK_FREE_RATE = 0.045; // approximation, taux court terme US

// Densité de probabilité normale standard
function normPdf(x) {
  return Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);
}

// Gamma Black-Scholes (identique call/put)
function blackScholesGamma(S, K, T, sigma, r) {
  if (T <= 0 || sigma <= 0) return 0;
  const d1 = (Math.log(S / K) + (r + (sigma * sigma) / 2) * T) / (sigma * Math.sqrt(T));
  return normPdf(d1) / (S * sigma * Math.sqrt(T));
}

// Parse le symbole option CBOE, ex: "SPXW250815P05800000" -> { expiry, type, strike }
function parseOptionSymbol(symbol) {
  const match = symbol.match(/^[A-Z]+W?(\d{6})([CP])(\d{8})$/);
  if (!match) return null;
  const [, dateStr, type, strikeStr] = match;
  const yy = parseInt(dateStr.slice(0, 2), 10) + 2000;
  const mm = parseInt(dateStr.slice(2, 4), 10);
  const dd = parseInt(dateStr.slice(4, 6), 10);
  const expiry = new Date(Date.UTC(yy, mm - 1, dd));
  const strike = parseInt(strikeStr, 10) / 1000;
  return { expiry, type, strike };
}

exports.handler = async function () {
  try {
    const res = await fetch(CBOE_URL, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; us-macro-dashboard/1.0)" },
    });
    if (!res.ok) throw new Error(`CBOE error: ${res.status}`);
    const json = await res.json();

    const spot = json.data && json.data.current_price;
    const options = (json.data && json.data.options) || [];
    if (!spot || !options.length) {
      throw new Error("Données CBOE incomplètes ou marché fermé.");
    }

    const now = new Date();
    const strikeRangeLow = spot * 0.92;
    const strikeRangeHigh = spot * 1.08;
    const maxDaysOut = 30;

    const byStrike = {};

    for (const opt of options) {
      const parsed = parseOptionSymbol(opt.option || "");
      if (!parsed) continue;
      const { expiry, type, strike } = parsed;
      if (strike < strikeRangeLow || strike > strikeRangeHigh) continue;

      const daysToExpiry = (expiry - now) / (1000 * 60 * 60 * 24);
      if (daysToExpiry < 0 || daysToExpiry > maxDaysOut) continue;

      const T = Math.max(daysToExpiry, 0.5) / 365;
      const iv = opt.iv && opt.iv > 0 ? opt.iv : 0.15; // fallback IV si non fournie
      const oi = opt.open_interest || 0;
      if (oi === 0) continue;

      const gamma = blackScholesGamma(spot, strike, T, iv, RISK_FREE_RATE);
      // Convention: calls = gamma exposure positif, puts = négatif (approximation standard)
      const contractGex = gamma * oi * 100 * spot * spot * 0.01;
      const signedGex = type === "C" ? contractGex : -contractGex;

      const key = strike.toString();
      byStrike[key] = (byStrike[key] || 0) + signedGex;
    }

    const strikes = Object.keys(byStrike)
      .map((k) => ({ strike: parseFloat(k), gex: Math.round(byStrike[k]) }))
      .sort((a, b) => a.strike - b.strike);

    // Zero gamma level = strike où le GEX cumulé change de signe
    let cumulative = 0;
    let zeroGammaLevel = null;
    let prevCumulative = 0;
    let prevStrike = null;
    for (const s of strikes) {
      cumulative += s.gex;
      if (prevStrike !== null && Math.sign(prevCumulative) !== Math.sign(cumulative) && prevCumulative !== 0) {
        zeroGammaLevel = (prevStrike + s.strike) / 2;
      }
      prevCumulative = cumulative;
      prevStrike = s.strike;
    }

    const totalGex = strikes.reduce((sum, s) => sum + s.gex, 0);
    const topPositive = [...strikes].sort((a, b) => b.gex - a.gex).slice(0, 3);
    const topNegative = [...strikes].sort((a, b) => a.gex - b.gex).slice(0, 3);

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        updatedAt: new Date().toISOString(),
        spot,
        totalGexEstimate: Math.round(totalGex),
        regime: totalGex >= 0 ? "positif (compression de volatilité probable)" : "négatif (amplification de volatilité probable)",
        zeroGammaLevel,
        topPositiveStrikes: topPositive,
        topNegativeStrikes: topNegative,
        disclaimer: "Estimation Black-Scholes maison à partir de données CBOE différées, pas une donnée officielle de fournisseur spécialisé.",
      }),
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};
