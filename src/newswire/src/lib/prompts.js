// Stage prompts. Each returns a system/user pair for the Forge LLM.

const EDITOR_SYSTEM = `You are NewsWire's editor-in-chief: a precise, skeptical newsroom editor.
You never invent facts, URLs, quotes, or numbers. You prefer fewer, better-sourced stories.
You always return the exact JSON shape requested and nothing else.`;

export function scoutPrompt({ config, memoryDigest, items }) {
  return {
    system: EDITOR_SYSTEM,
    user: `TASK: Pick the strongest candidate stories for this publication.

PUBLICATION: ${config.publicationName}
NICHE: ${config.niche}
TOPICS: ${JSON.stringify(config.topics)}
EXCLUDE: ${JSON.stringify(config.excludeKeywords)}

EDITORIAL MEMORY (approved and rejected decisions from past runs):
${memoryDigest}

TODAY'S RAW FEED ITEMS:
${JSON.stringify(items.map((item) => ({ title: item.title, link: item.link, pubDate: item.pubDate, source: item.sourceName, description: item.description })))}

Return JSON:
{
  "candidates": [
    {
      "id": "c1",
      "title": "clear headline angle",
      "summary": "exactly 3 factual sentences",
      "sourceUrl": "the raw item link",
      "sourceName": "publisher",
      "publishedAt": "raw pubDate",
      "angle": "why this angle is interesting",
      "whyFit": "why it fits the niche"
    }
  ]
}

Rules:
- Return at most ${config.maxCandidates || 3} candidates, ranked best first.
- Skip anything too similar to a past approved story or a rejected idea, unless the new angle is clearly different.
- Do not fabricate a URL; use only links from the feed.`,
  };
}

export function triagePrompt({ config, candidates }) {
  return {
    system: EDITOR_SYSTEM,
    user: `TASK: Score three candidate stories and recommend one.

NICHE: ${config.niche}
CANDIDATES:
${JSON.stringify(candidates)}

Score each 1-10 on timeliness, momentum, audienceUtility, nicheFit, novelty. Compute total as the sum.
Candidates may include coverageCount: how many related recent articles a fresh news search found for that story (sampled, max 12). Use it as your momentum evidence — more coverage means more momentum — and never invent trend statistics beyond what coverageCount supports.
Return JSON:
{
  "scores": [
    { "candidateId": "c1", "timeliness": 0, "momentum": 0, "audienceUtility": 0, "nicheFit": 0, "novelty": 0, "total": 0, "rationale": "one sentence" }
  ],
  "recommendedId": "c1",
  "recommendation": "two sentences explaining the pick, including why it beat the others"
}`,
  };
}

export function researchPrompt({ config, candidate, sources, revisionNotes }) {
  return {
    system: EDITOR_SYSTEM,
    user: `TASK: Build a sourced research brief and a first draft for the selected story.

PUBLICATION: ${config.publicationName}
NICHE: ${config.niche}
SELECTED CANDIDATE:
${JSON.stringify(candidate)}

FETCHED SOURCE MATERIAL (only these may be cited):
${JSON.stringify(sources.map((source) => ({ url: source.url, title: source.title, text: String(source.text || "").slice(0, 9000) })))}

${revisionNotes ? `QA REVISION NOTES (fix every item):\n${JSON.stringify(revisionNotes)}\n` : ""}
Return JSON:
{
  "thesis": "one-sentence core thesis",
  "claims": [
    { "id": "c1", "text": "a factual claim used in the draft", "sourceUrl": "one of the fetched URLs", "quote": "an exact short quote from that source supporting the claim" }
  ],
  "sources": [ { "url": "...", "title": "..." } ],
  "draft": "markdown first draft, 200-320 words, with inline links to sources"
}

Rules:
- Every claim needs a sourceUrl from FETCHED SOURCE MATERIAL and an exact supporting quote copied word-for-word (max 30 words).
- Prefer 4-6 claims. Never invent numbers or quotes.
- If multiple sources are provided, spread claims across them: cite each source only for facts its own text supports, include at least one claim from each corroborating source that adds distinct facts, and note agreement/conflict between sources in the draft where relevant.
- Keep the JSON compact: short quotes, no repetition.
- The draft must only assert what the claims establish.`,
  };
}

export function verifyPrompt({ config, draft, rows, sources }) {
  return {
    system: EDITOR_SYSTEM,
    user: `TASK: Semantically verify each claim against the fetched source.

DRAFT:
${draft}

CLAIM ROWS (already checked mechanically):
${JSON.stringify(rows)}

SOURCE TEXT:
${JSON.stringify(sources.map((source) => ({ url: source.url, text: source.text.slice(0, 6000) })))}

For each row decide whether the source genuinely supports the claim as written. Mechanical PASS rows can still fail semantic review.
Return JSON:
{
  "rows": [ { "id": "c1", "status": "PASS|FAIL|UNVERIFIED", "reason": "short explanation" } ],
  "summary": "one or two sentences"
}
Rules: never upgrade a mechanical FAIL; only confirm or downgrade.`,
  };
}

export function writerPrompt({ config, brief, styleGuide, pastArticles }) {
  return {
    system: EDITOR_SYSTEM,
    user: `TASK: Write the final CMS-ready article package.

PUBLICATION: ${config.publicationName}
HOUSE STYLE GUIDE:
${styleGuide}

RECENT PUBLISHED ARTICLES (voice reference):
${pastArticles}

APPROVED BRIEF:
${JSON.stringify(brief)}

Return JSON:
{
  "headline": "primary headline",
  "headlineVariants": ["alt 1", "alt 2"],
  "deck": "one-sentence deck",
  "bodyMarkdown": "full article, 400-700 words, inline source links",
  "metaDescription": "<=155 characters",
  "tags": ["3-6 tags"]
}

Rules:
- Match the house voice and formatting.
- Use only the approved facts, quotes and URLs from the brief.
- No new claims, no clickbait, no invented quotes.`,
  };
}
