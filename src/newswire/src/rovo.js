import { askJson } from "./lib/llm";
import { triagePrompt } from "./lib/prompts";

// Tools exposed to the NewsWire Editor Rovo agent through `action` modules.
// These are the same prompts/checks the pipeline uses, so chat behaviour and
// pipeline behaviour cannot drift apart.

export async function scoreCandidates(payload) {
  const raw = payload.candidates || "[]";
  const candidates = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!Array.isArray(candidates) || !candidates.length) {
    return JSON.stringify({ scores: [], recommendedId: null });
  }
  const result = await askJson({
    ...triagePrompt({
      config: { niche: payload.niche || "the publication's niche" },
      candidates,
    }),
    maxTokens: 2500,
  });
  return JSON.stringify(result);
}

export async function recordVerdict(payload) {
  const rows = JSON.parse(payload.matrix || "[]");
  const counts = rows.reduce(
    (acc, row) => {
      acc[row.status === "PASS" ? "pass" : row.status === "FAIL" ? "fail" : "unverified"] += 1;
      return acc;
    },
    { pass: 0, fail: 0, unverified: 0 }
  );
  // The verdict must follow from the matrix, never the other way round.
  const effectiveVerdict = counts.fail === 0 && counts.unverified === 0 && rows.length > 0 ? "APPROVED" : "DECLINED";
  return JSON.stringify({
    verdict: payload.verdict,
    effectiveVerdict,
    verdictConsistent: payload.verdict === effectiveVerdict,
    counts,
  });
}
