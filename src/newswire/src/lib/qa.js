import { normalize } from "./text";
import { askJson } from "./llm";
import { verifyPrompt } from "./prompts";

// Layer 1: deterministic checks against the fetched bibliography.
export function deterministicMatrix({ claims, sources }) {
  const sourceText = normalize((sources || []).map((source) => `${source.title} ${source.text}`).join("\n"));

  return (claims || []).map((claim, index) => {
    const base = {
      id: claim.id || `c${index + 1}`,
      claim: claim.text,
      sourceUrl: claim.sourceUrl || "",
      quote: claim.quote || "",
      status: "PASS",
      reason: "Matched to a fetched source.",
    };

    if (!claim.sourceUrl) return { ...base, status: "FAIL", reason: "Claim has no source URL." };

    const source = (sources || []).find((item) => item.url === claim.sourceUrl);
    if (!source) return { ...base, status: "UNVERIFIED", reason: "Cited URL was not fetched during research." };

    if (claim.quote) {
      const needle = normalize(claim.quote).slice(0, 120);
      if (needle && !normalize(source.text).includes(needle)) {
        return { ...base, status: "FAIL", reason: "Quoted evidence was not found in the fetched source." };
      }
    }

    const numbers = String(claim.text).match(/\b\d[\d.,%]*\b/g) || [];
    const missing = numbers.filter((number) => !sourceText.includes(normalize(number)));
    if (missing.length) {
      return { ...base, status: "FAIL", reason: `Numbers not present in any fetched source: ${missing.join(", ")}` };
    }

    return base;
  });
}

// Layer 2: semantic review by the model. It can confirm or downgrade a row.
export async function semanticMatrix({ config, draft, rows, sources }) {
  try {
    const result = await askJson(verifyPrompt({ config, draft, rows, sources }));
    const byId = new Map((result.rows || []).map((row) => [row.id, row]));
    return rows.map((row) => {
      const reviewed = byId.get(row.id);
      if (!reviewed) return row;
      if (row.status === "FAIL") return row;
      return {
        ...row,
        status: reviewed.status || row.status,
        reason: reviewed.reason || row.reason,
      };
    });
  } catch (error) {
    // A semantic-review outage must not silently approve a draft.
    return rows.map((row) =>
      row.status === "PASS"
        ? { ...row, status: "UNVERIFIED", reason: `Semantic review unavailable: ${String(error).slice(0, 120)}` }
        : row
    );
  }
}

// Strict QA (default): every claim must PASS. Advisory QA: only outright
// FAILs block — UNVERIFIED rows proceed with the human gate as backstop.
export function verdictFor(rows, strict = true) {
  const list = rows || [];
  const approved = strict
    ? list.length > 0 && list.every((row) => row.status === "PASS")
    : !list.some((row) => row.status === "FAIL");
  return approved ? "APPROVED" : "DECLINED";
}

export function critiqueFor(rows) {
  return (rows || [])
    .filter((row) => row.status !== "PASS")
    .map((row) => `${row.id}: ${row.reason} (${row.claim})`);
}
