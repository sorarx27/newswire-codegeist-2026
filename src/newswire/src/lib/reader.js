import api from "@forge/api";
import { truncate } from "./text";

// Fetches readable article text through Jina Reader, a single declared egress
// domain that can retrieve arbitrary public URLs (including Google News
// redirect links, which the reader follows server-side).
export async function fetchArticle(url, fallbackText = "") {
  if (!url) return { url, text: fallbackText, ok: false };

  const resolvedUrl = url;

  try {
    const response = await api.fetch(`https://r.jina.ai/${resolvedUrl}`, {
      headers: { Accept: "text/plain", "X-Return-Format": "markdown" },
    });
    if (!response.ok) {
      return { url: resolvedUrl, requestedUrl: url, text: fallbackText, ok: false, error: `Reader returned ${response.status}` };
    }
    const text = await response.text();
    // A resolved Google News redirect that lands on a consent/interstitial
    // page yields little text; treat very short bodies as a miss so QA sees
    // the fallback instead of hollow evidence.
    if (text.trim().length < 400) {
      return { url: resolvedUrl, requestedUrl: url, text: fallbackText, ok: false, error: "Reader returned too little text." };
    }
    return { url: resolvedUrl, requestedUrl: url, text: truncate(text, 12000), ok: true };
  } catch (error) {
    return { url: resolvedUrl, requestedUrl: url, text: fallbackText, ok: false, error: String(error) };
  }
}
