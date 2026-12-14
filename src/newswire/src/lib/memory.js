import { getMemoryEntries } from "./state";
import { escapeHtml } from "./text";

// Compact context block injected into the Scout prompt.
export async function getMemoryDigest(limit = 10) {
  const entries = (await getMemoryEntries()).slice(0, limit);
  if (!entries.length) return "No prior editorial decisions yet.";

  const approved = entries.filter((entry) => entry.decision === "APPROVED");
  const rejected = entries.filter((entry) => entry.decision === "REJECTED");
  const saved = entries.filter((entry) => entry.decision === "SAVED");
  const negatives = [...new Set(rejected.flatMap((entry) => entry.negativeKeywords || []))];

  return [
    `Recent approvals (${approved.length}):`,
    ...approved.map((entry) => `- ${entry.title}`),
    `Recent rejections (${rejected.length}):`,
    ...rejected.map((entry) => `- ${entry.title} :: ${entry.reason}`),
    saved.length ? `Saved for later (already on the board, do not re-pitch):\n${saved.map((entry) => `- ${entry.title}`).join("\n")}` : "",
    negatives.length ? `Auto-derived negative keywords: ${negatives.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function memoryStorageRow(entry) {
  const verdict =
    entry.decision === "APPROVED" ? "Approved" : entry.decision === "SAVED" ? "Saved" : "Rejected";
  return `<tr>
  <td>${escapeHtml(entry.date || "")}</td>
  <td>${escapeHtml(entry.title || "")}</td>
  <td>${escapeHtml(verdict)}</td>
  <td>${escapeHtml(entry.reason || "")}</td>
  <td>${escapeHtml(entry.issueKey || "")}</td>
</tr>`;
}

export const MEMORY_TABLE_HEADER = `<table>
<thead><tr><th>Date</th><th>Story</th><th>Decision</th><th>Reason</th><th>Ticket</th></tr></thead>
<tbody>`;
