import api from "@forge/api";

// Fetches a publisher RSS/Atom feed through Jina Reader (already a declared
// egress domain), which renders feeds as Markdown with [title](url) links.
// This lets newsrooms point Scout at their own publications' feeds with no
// API key and no per-domain egress declarations.
export async function fetchFeedItems(feedUrl) {
  const response = await api.fetch(`https://r.jina.ai/${feedUrl}`, {
    headers: { Accept: "text/plain", "X-Return-Format": "markdown" },
  });
  if (!response.ok) throw new Error(`Feed fetch failed (${response.status}) for ${feedUrl}`);

  const text = await response.text();
  const items = [];
  const seen = new Set();
  const pattern = /\[([^\]]{10,240})\]\((https?:\/\/[^)\s]+)\)/g;
  let match;
  while ((match = pattern.exec(text))) {
    const title = match[1].trim();
    const link = match[2].trim();
    if (title.startsWith("http")) continue; // bare URL echoes in Jina output
    if (seen.has(link)) continue;
    seen.add(link);

    let sourceName = "";
    try {
      sourceName = new URL(link).hostname.replace(/^www\./, "");
    } catch {
      sourceName = "";
    }
    items.push({
      title,
      link,
      pubDate: "",
      description: "",
      sourceName,
      sourceUrl: link,
    });
    if (items.length >= 8) break;
  }
  return items;
}
