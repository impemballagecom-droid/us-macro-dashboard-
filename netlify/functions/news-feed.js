// netlify/functions/news-feed.js
// Sources RSS publiques et gratuites, sans clé :
// - Federal Reserve (communiqués officiels)
// - Maison Blanche (briefing room)
// - CNBC Economy (actualités macro généralistes)
// Usage: /api/news-feed

const fetch = require("node-fetch");

const FEEDS = [
  { name: "Federal Reserve", url: "https://www.federalreserve.gov/feeds/press_all.xml" },
  { name: "Maison Blanche", url: "https://www.whitehouse.gov/briefing-room/feed/" },
  { name: "CNBC Economy", url: "https://www.cnbc.com/id/20910258/device/rss/rss.html" },
];

// Parseur RSS minimaliste (regex) pour éviter une dépendance XML lourde.
function parseRss(xml, sourceName, limit = 6) {
  const items = [];
  const itemBlocks = xml.split(/<item[\s>]/i).slice(1);
  for (const block of itemBlocks.slice(0, limit)) {
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);

    const clean = (s) =>
      s
        ? s
            .replace(/<!\[CDATA\[/g, "")
            .replace(/\]\]>/g, "")
            .trim()
        : "";

    if (titleMatch) {
      items.push({
        source: sourceName,
        title: clean(titleMatch[1]),
        link: clean(linkMatch ? linkMatch[1] : ""),
        pubDate: clean(dateMatch ? dateMatch[1] : ""),
      });
    }
  }
  return items;
}

exports.handler = async function () {
  try {
    const results = await Promise.allSettled(
      FEEDS.map(async (feed) => {
        const res = await fetch(feed.url, {
          headers: { "User-Agent": "Mozilla/5.0 (compatible; us-macro-dashboard/1.0)" },
        });
        if (!res.ok) throw new Error(`${feed.name} error: ${res.status}`);
        const xml = await res.text();
        return parseRss(xml, feed.name);
      })
    );

    const allItems = [];
    const errors = [];
    results.forEach((r, i) => {
      if (r.status === "fulfilled") {
        allItems.push(...r.value);
      } else {
        errors.push(`${FEEDS[i].name}: ${r.reason.message}`);
      }
    });

    // Tri approximatif par date (best-effort, formats de date variables selon les flux)
    allItems.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        updatedAt: new Date().toISOString(),
        items: allItems.slice(0, 20),
        errors: errors.length ? errors : undefined,
      }),
    };
  } catch (err) {
    return { statusCode: 500, body: JSON.stringify({ error: err.message }) };
  }
};
