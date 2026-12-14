import api from "@forge/api";

function decodeEntities(value) {
  return String(value || "")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

function stripTags(value) {
  return decodeEntities(String(value || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function parseRss(xml) {
  const items = [];
  const itemPattern = /<item>([\s\S]*?)<\/item>/g;
  let match;
  while ((match = itemPattern.exec(xml))) {
    const block = match[1];
    const pick = (tag) => {
      const found = block.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
      return found ? found[1] : "";
    };
    const sourceMatch = block.match(/<source[^>]*url="([^"]*)"[^>]*>([\s\S]*?)<\/source>/);
    const title = stripTags(pick("title"));
    items.push({
      title,
      link: stripTags(pick("link")),
      pubDate: stripTags(pick("pubDate")),
      description: stripTags(pick("description")),
      sourceName: sourceMatch ? stripTags(sourceMatch[2]) : "",
      sourceUrl: sourceMatch ? decodeEntities(sourceMatch[1]) : "",
    });
  }
  return items;
}

function buildQuery(topics, excludes) {
  const positive = [];
  for (const topic of topics || []) {
    const words = topic.keywords?.length ? topic.keywords : [topic.label];
    for (const word of words) if (word) positive.push(`"${word}"`);
  }
  const base = positive.length ? positive.join(" OR ") : "technology news";
  const negatives = (excludes || []).filter(Boolean).map((word) => `-"${word}"`).join(" ");
  return [base, negatives].filter(Boolean).join(" ");
}

// Keyless live discovery through Google News RSS. Pass rawQuery for an
// unquoted multi-term search (Google News ANDs the terms), which is how
// same-story coverage from other outlets is found for a headline.
export async function discoverNews({ topics, excludeKeywords, freshnessHours = 72, rawQuery = "" }) {
  const query = rawQuery || buildQuery(topics, excludeKeywords);
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;

  const response = await api.fetch(url, { headers: { Accept: "application/rss+xml, application/xml, text/xml" } });
  if (!response.ok) throw new Error(`News search failed: ${response.status}`);

  const xml = await response.text();
  const cutoff = Date.now() - freshnessHours * 3600 * 1000;
  const seen = new Set();

  return parseRss(xml)
    .filter((item) => item.title && item.link)
    .filter((item) => {
      const time = item.pubDate ? new Date(item.pubDate).getTime() : Date.now();
      return Number.isNaN(time) || time >= cutoff;
    })
    .filter((item) => {
      const key = item.title.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 12)
    .map((item, index) => ({ ...item, id: `rss-${index + 1}` }));
}
