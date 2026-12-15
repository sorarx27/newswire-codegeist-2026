import { kvs } from "@forge/kvs";
import { CONFIG_KEY } from "./constants";

export const DEFAULT_CONFIG = {
  version: 0,
  seeded: false,
  setupComplete: false,
  publicationName: "NewsWire Demo Desk",
  niche: "Enterprise AI and developer infrastructure",
  topics: [
    { label: "AI agents", keywords: ["AI agent", "agentic workflow"], weight: 3 },
    { label: "Cloud tooling", keywords: ["serverless", "cloud platform"], weight: 2 },
  ],
  excludeKeywords: ["crypto", "celebrity"],
  rssFeeds: [],
  freshnessHours: 72,
  maxCandidates: 3,
  jiraProjectKey: "",
  confluenceSpaceKey: "",
  confluenceSpaceId: "",
  newsroomParentPageId: "",
  styleGuidePageId: "",
  archiveParentPageId: "",
  memoryPageId: "",
  gates: { storySelection: "HUMAN", qaFactCheck: "AUTO" },
  qa: { strict: true, maxAutoLoops: 1 },
  schedule: { enabled: false },
  defaultAssigneeAccountId: "",
};

export async function getConfig() {
  const stored = await kvs.get(CONFIG_KEY);
  return stored ? { ...DEFAULT_CONFIG, ...stored } : { ...DEFAULT_CONFIG };
}

export async function saveConfig(patch, accountId) {
  const current = await getConfig();
  const next = {
    ...current,
    ...patch,
    version: (current.version || 0) + 1,
    updatedAt: new Date().toISOString(),
    updatedBy: accountId || "unknown",
  };
  await kvs.set(CONFIG_KEY, next);
  return next;
}
