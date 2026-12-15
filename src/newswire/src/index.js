import Resolver from "@forge/resolver";
import { getConfig, saveConfig } from "./lib/config";
import { listProjects, searchSavedStories, getIssueStatuses } from "./lib/jira";
import { listSpaces, resolveSpaceId } from "./lib/confluence";
import { seedDemo } from "./seed";
import { startRun, selectCandidate, approveQa, saveForLater, getSavedTopic, runSavedTopic, markRunComplete, discardCycle } from "./pipeline";
import { listRuns, getRun, getMemoryEntries } from "./lib/state";

const appResolver = new Resolver();

function parseTopics(text) {
  return String(text || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [maybeLabel, maybeKeywords] = line.includes(":") ? line.split(/:(.+)/) : ["", line];
      const label = maybeLabel.trim();
      const keywords = (maybeKeywords || "")
        .split(",")
        .map((word) => word.trim())
        .filter(Boolean);
      return { label: label || keywords[0] || "Topic", keywords, weight: 1 };
    })
    .filter((topic) => topic.keywords.length);
}

appResolver.define("getState", async () => {
  const [config, runs] = await Promise.all([getConfig(), listRuns()]);
  let activeRun = runs[0] || null;

  let savedStories = [];
  try {
    savedStories = await searchSavedStories(config.jiraProjectKey);
  } catch {
    savedStories = [];
  }

  // Live Jira status overlays the stored stage: a ticket the assignee closed
  // in Jira shows as Complete here without any polling/sync job.
  let statusByKey = {};
  try {
    statusByKey = await getIssueStatuses(runs.map((run) => run.issueKey));
  } catch {
    statusByKey = {};
  }
  if (activeRun?.finalPageId && statusByKey[activeRun.issueKey]?.category === "done") {
    activeRun = { ...activeRun, stage: "COMPLETE" };
  }

  return {
    config,
    runs: runs.map((run) => {
      const qaRows = (run.qaHistory || []).flatMap((attempt) => attempt.rows || []);
      const coverageValues = (run.candidates || [])
        .map((c) => c.coverageCount)
        .filter((value) => typeof value === "number");
      return {
        issueKey: run.issueKey,
        stage: run.stage,
        jiraStatus: statusByKey[run.issueKey]?.name || "",
        jiraCategory: statusByKey[run.issueKey]?.category || "",
        updatedAt: run.updatedAt,
        candidates: run.candidates?.length || 0,
        headline: run.package?.headline || run.candidates?.find((c) => c.id === run.selectedCandidateId)?.title || "",
        finalPageId: run.finalPageId || null,
        briefPageId: run.briefPageId || null,
        qaChecks: qaRows.length,
        qaPasses: qaRows.filter((row) => row.status === "PASS").length,
        qaVerdict: run.qaHistory?.[run.qaHistory.length - 1]?.verdict || "",
        avgCoverage: coverageValues.length
          ? coverageValues.reduce((sum, value) => sum + value, 0) / coverageValues.length
          : null,
      };
    }),
    savedStories,
    activeRun,
  };
});

appResolver.define("listProjects", async () => {
  try {
    return await listProjects();
  } catch (error) {
    return { error: String(error), items: [] };
  }
});

appResolver.define("listSpaces", async () => {
  try {
    return await listSpaces();
  } catch (error) {
    return { error: String(error), items: [] };
  }
});

appResolver.define("saveSettings", async ({ payload, context }) => {
  const patch = {};
  const publicationName = String(payload.publicationName || "").trim();
  if (publicationName) patch.publicationName = publicationName;
  const niche = String(payload.niche || "").trim();
  if (niche) patch.niche = niche;
  if (payload.topicsText !== undefined) patch.topics = parseTopics(payload.topicsText);
  if (payload.rssFeedsText !== undefined) {
    patch.rssFeeds = String(payload.rssFeedsText)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => /^https?:\/\/\S+$/.test(line));
  }
  if (payload.excludeText !== undefined) {
    patch.excludeKeywords = String(payload.excludeText)
      .split(",")
      .map((word) => word.trim())
      .filter(Boolean);
  }
  if (payload.styleGuidePageId !== undefined) patch.styleGuidePageId = payload.styleGuidePageId.trim();
  if (payload.jiraProjectKey !== undefined) patch.jiraProjectKey = payload.jiraProjectKey;
  if (payload.confluenceSpaceKey !== undefined) {
    patch.confluenceSpaceKey = payload.confluenceSpaceKey;
    try {
      patch.confluenceSpaceId = await resolveSpaceId(payload.confluenceSpaceKey);
    } catch {
      patch.confluenceSpaceId = "";
    }
  }
  if (payload.gateSelection !== undefined || payload.gateQa !== undefined) {
    const gates = { ...(await getConfig()).gates };
    if (payload.gateSelection !== undefined) gates.storySelection = payload.gateSelection;
    if (payload.gateQa !== undefined) gates.qaFactCheck = payload.gateQa;
    patch.gates = gates;
  }
  if (payload.maxCandidates !== undefined) {
    const value = Math.round(Number(payload.maxCandidates));
    if (Number.isFinite(value)) patch.maxCandidates = Math.min(5, Math.max(1, value));
  }
  if (payload.freshnessHours !== undefined) {
    const value = Math.round(Number(payload.freshnessHours));
    if (Number.isFinite(value)) patch.freshnessHours = Math.min(336, Math.max(12, value));
  }
  if (payload.qaStrict !== undefined || payload.qaLoops !== undefined) {
    const qa = { ...((await getConfig()).qa || {}) };
    if (payload.qaStrict !== undefined) qa.strict = Boolean(payload.qaStrict);
    if (payload.qaLoops !== undefined) {
      const loops = Math.round(Number(payload.qaLoops));
      if (Number.isFinite(loops)) qa.maxAutoLoops = Math.min(2, Math.max(0, loops));
    }
    patch.qa = qa;
  }
  if (payload.scheduleEnabled !== undefined || payload.scheduleIntervalHours !== undefined) {
    const schedule = { ...((await getConfig()).schedule || {}) };
    if (payload.scheduleEnabled !== undefined) schedule.enabled = Boolean(payload.scheduleEnabled);
    if (payload.scheduleIntervalHours !== undefined) {
      const hours = Math.round(Number(payload.scheduleIntervalHours));
      if (Number.isFinite(hours)) schedule.intervalHours = Math.min(720, Math.max(4, hours));
    }
    patch.schedule = schedule;
  }
  if (payload.setupComplete !== undefined) patch.setupComplete = Boolean(payload.setupComplete);
  return saveConfig(patch, context.accountId);
});

appResolver.define("seed", async ({ payload, context }) => {
  return seedDemo({
    projectKey: payload.projectKey,
    spaceKey: payload.spaceKey,
    accountId: context.accountId,
    createDedicatedProject: Boolean(payload.createProject),
  });
});

appResolver.define("startRun", async ({ payload, context }) => {
  return startRun({ projectKey: payload.projectKey, accountId: context.accountId, assigneeAccountId: payload.assigneeAccountId || "" });
});

appResolver.define("selectCandidate", async ({ payload }) => {
  return selectCandidate({ issueKey: payload.issueKey, candidateId: payload.candidateId });
});

appResolver.define("saveCandidateForLater", async ({ payload }) => {
  return saveForLater({ issueKey: payload.issueKey, candidateId: payload.candidateId });
});

appResolver.define("getSavedStory", async ({ payload }) => {
  return getSavedTopic(payload.savedIssueKey);
});

appResolver.define("runSavedTopic", async ({ payload, context }) => {
  return runSavedTopic({ savedIssueKey: payload.savedIssueKey, assigneeAccountId: payload.assigneeAccountId || "", accountId: context.accountId });
});

appResolver.define("markRunComplete", async ({ payload }) => {
  return markRunComplete({ issueKey: payload.issueKey });
});

appResolver.define("discardCycle", async ({ payload }) => {
  return discardCycle({ issueKey: payload.issueKey });
});

appResolver.define("approveQa", async ({ payload }) => {
  return approveQa({ issueKey: payload.issueKey, decision: payload.decision });
});

appResolver.define("getRun", async ({ payload }) => {
  const run = await getRun(payload.issueKey);
  if (!run) return run;
  try {
    const statuses = await getIssueStatuses([payload.issueKey]);
    const status = statuses[payload.issueKey];
    if (status?.category === "done") return { ...run, stage: "COMPLETE", jiraStatus: status.name };
    if (status) return { ...run, jiraStatus: status.name };
  } catch {
    // Fall back to the stored stage.
  }
  return run;
});

appResolver.define("getMemory", async () => {
  return getMemoryEntries();
});

export const resolver = appResolver.getDefinitions();
