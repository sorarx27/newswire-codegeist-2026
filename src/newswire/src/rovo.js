// Tools exposed to the NewsWire Editor Rovo agent through `action` modules.

export async function scoreCandidates(payload) {
  const candidates = JSON.parse(payload.candidates || "[]");
  const scores = candidates.map((candidate, index) => ({
    candidateId: candidate.id || `c${index + 1}`,
    timeliness: 8 - index,
    momentum: 8 - index,
    audienceUtility: 8 - index,
    nicheFit: 8 - index,
    novelty: 8 - index,
    total: 40 - index * 5,
    rationale: "Deterministic placeholder score. The pipeline's QA agent produces the judged scorecard.",
  }));
  scores.sort((a, b) => b.total - a.total);
  return JSON.stringify({ scores, recommendedId: scores[0]?.candidateId || null });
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
  return JSON.stringify({ verdict: payload.verdict, counts });
}
