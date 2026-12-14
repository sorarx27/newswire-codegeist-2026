import { kvs } from "@forge/kvs";
import { RUN_PREFIX, RUN_INDEX_KEY } from "./constants";

export async function getRun(issueKey) {
  return (await kvs.get(`${RUN_PREFIX}${issueKey}`)) || null;
}

export async function saveRun(run) {
  const next = { ...run, updatedAt: new Date().toISOString() };
  await kvs.set(`${RUN_PREFIX}${run.issueKey}`, next);

  const index = (await kvs.get(RUN_INDEX_KEY)) || [];
  const nextIndex = [run.issueKey, ...index.filter((key) => key !== run.issueKey)].slice(0, 20);
  await kvs.set(RUN_INDEX_KEY, nextIndex);
  return next;
}

export async function listRuns() {
  const index = (await kvs.get(RUN_INDEX_KEY)) || [];
  const runs = await Promise.all(index.map((key) => getRun(key)));
  return runs.filter(Boolean);
}

export async function listMemoryEntries(limit = 25) {
  const { MEMORY_INDEX_KEY } = await import("./constants");
  const entries = (await kvs.get(MEMORY_INDEX_KEY)) || [];
  return entries.slice(0, limit);
}

export async function appendMemoryEntry(entry) {
  const { MEMORY_INDEX_KEY } = await import("./constants");
  const entries = (await kvs.get(MEMORY_INDEX_KEY)) || [];
  const next = [entry, ...entries].slice(0, 200);
  await kvs.set(MEMORY_INDEX_KEY, next);
  return next;
}

// Full candidate payload for a saved-for-later ticket, so the topic can be
// re-run later without re-scraping the Jira description.
export async function saveSavedCandidate(savedIssueKey, data) {
  await kvs.set(`saved:${savedIssueKey}`, data);
}

export async function getSavedCandidate(savedIssueKey) {
  return (await kvs.get(`saved:${savedIssueKey}`)) || null;
}

export async function getMemoryEntries() {
  const { MEMORY_INDEX_KEY } = await import("./constants");
  return (await kvs.get(MEMORY_INDEX_KEY)) || [];
}
