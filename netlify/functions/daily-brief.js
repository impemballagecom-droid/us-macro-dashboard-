// netlify/functions/daily-brief.js
// Agrège fred-data + finnhub-earnings + cftc-cot puis demande à Claude
// de produire un brief de synthèse orienté impact SP500/ES/MES.
// Clé requise : ANTHROPIC_API_KEY (variable d'environnement Netlify).

const fetch = require("node-fetch");

exports.handler = async function (event) {
  const anthropicKey = process.env.ANTHROPIC_API_KEY;
  if (!anthropicKey) {
    return { statusCode: 500, body: JSON.stringify({ error: "ANTHROPIC_API_KEY manquante." }) };
  }

  const base = `${event.headers["x-forwarded-proto"] || "https"}://${event.headers.host}`;

  try {
    const [fredRes, earningsRes, cotRes, gexRes, polymarketRes, newsRes] = await Promise.all([
      fetch(`${base}/api/fred-data`).then((r) => r.json()),
      fetch(`${base}/api/finnhub-earnings`).then((r) => r.json()),
      fetch(`${base}/api/cftc-cot`).then((r) => r.json()),
      fetch(`${base}/api/options-gex`).then((r) => r.json()).catch(() => null),
      fetch(`${base}/api/polymarket`).then((r) => r.json()).catch(() => null),
      fetch(`${base}/api/news-feed`).then((r) => r.json()).catch(() => null),
    ]);

    const prompt = `Tu es un analyste macro pour un trader de futures MES (Micro E-mini S&P 500) en scalping intraday.
Voici les données du jour, en JSON brut. Certains indicateurs incluent un champ "release_status"
("initial" = première publication, pas encore révisée, donc statistiquement moins fiable ;
"revised" = déjà corrigé) — tiens-en compte dans ta lecture si présent, un chiffre "initial"
mérite plus de prudence qu'un chiffre "revised".
Voici les données du jour, en JSON brut :

DONNÉES FRED (taux, inflation, liquidité) :
${JSON.stringify(fredRes.data, null, 2)}

CALENDRIER EARNINGS (mega caps + autres) :
${JSON.stringify(earningsRes, null, 2)}

POSITIONNEMENT COT (E-mini S&P 500) :
${JSON.stringify(cotRes.history ? cotRes.history.slice(0, 2) : [], null, 2)}

GAMMA EXPOSURE ESTIMÉ (SPX, calcul maison, indicatif) :
${gexRes && !gexRes.error ? JSON.stringify(gexRes, null, 2) : "Non disponible"}

PROBABILITÉS DE MARCHÉ (Polymarket, événements macro/Fed) :
${polymarketRes && !polymarketRes.error ? JSON.stringify(polymarketRes.markets, null, 2) : "Non disponible"}

ACTUALITÉS RÉCENTES (Fed, Maison Blanche, macro) :
${newsRes && !newsRes.error ? JSON.stringify(newsRes.items.slice(0, 8).map((i) => ({ source: i.source, title: i.title })), null, 2) : "Non disponible"}

Produis un brief court et actionnable en français, structuré ainsi :
1. Catalyseurs du jour (earnings mega cap, données macro à venir, actualités/déclarations notables)
2. Contexte de liquidité/taux (est-ce plutôt favorable ou défavorable au risque)
3. Positionnement institutionnel (COT) et gamma exposure (GEX) — qu'est-ce que ça suggère sur le régime de volatilité attendu
4. Ce que le marché price via Polymarket sur les événements macro à venir, si pertinent
5. Un paragraphe de synthèse : risque d'expansion de range ou plutôt range-bound aujourd'hui, et pourquoi.
Reste factuel, pas de conseil d'investissement direct, juste une lecture de contexte.`;

    const claudeRes = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": anthropicKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-6",
        max_tokens: 1000,
        messages: [{ role: "user", content: prompt }],
      }),
    });

    if (!claudeRes.ok) {
      const errText = await claudeRes.text();
      throw new Error(`Anthropic API error: ${claudeRes.status} - ${errText}`);
    }

    const claudeData = await claudeRes.json();
    const briefText = (claudeData.content || [])
      .map((block) => (block.type === "text" ? block.text : ""))
      .join("\n");

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ updatedAt: new Date().toISOString(), brief: briefText }),
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};
