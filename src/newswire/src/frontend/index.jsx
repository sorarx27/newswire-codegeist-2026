import React, { useEffect, useMemo, useState } from "react";
import { invoke } from "@forge/bridge";
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  ButtonGroup,
  CodeBlock,
  Heading,
  Inline,
  Link,
  LoadingButton,
  Lozenge,
  ProgressBar,
  ProgressTracker,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
  TextArea,
  Textfield,
  Toggle,
  UserPicker,
} from "@forge/react";

const RUNNING = ["SCOUTING", "TRIAGE", "RESEARCHING", "VERIFYING", "WRITING"];
const PIPELINE_STEPS = ["Scout", "Triage", "Research", "Verify", "Write", "Publish"];
const WIZARD_STEPS = ["Connect", "Settings", "Desk"];

// Stored stage overlaid with the live Jira status: closed in Jira = Complete here.
function displayStage(entry) {
  if (!entry) return "";
  return entry.jiraCategory === "done" || entry.stage === "COMPLETE" ? "COMPLETE" : entry.stage;
}

function stageAppearance(stage) {
  if (stage === "READY_TO_PUBLISH" || stage === "COMPLETE") return "success";
  if (stage === "FAILED" || stage === "DISCARDED") return "removed";
  if (String(stage || "").startsWith("AWAITING")) return "moved";
  return "inprogress";
}

function statusAppearance(status) {
  if (status === "PASS") return "success";
  if (status === "FAIL") return "removed";
  return "moved";
}

function stageIndex(stage) {
  switch (stage) {
    case "SCOUTING":
      return 0;
    case "TRIAGE":
    case "AWAITING_SELECTION":
      return 1;
    case "RESEARCHING":
      return 2;
    case "VERIFYING":
    case "AWAITING_QA_SIGNOFF":
      return 3;
    case "WRITING":
      return 4;
    case "READY_TO_PUBLISH":
    case "COMPLETE":
      return 6;
    default:
      return 0;
  }
}

function trackerItems(stage) {
  const current = stageIndex(stage);
  return PIPELINE_STEPS.map((label, index) => {
    if (stage === "READY_TO_PUBLISH" || index < current) {
      return { id: String(index), label, percentageComplete: 100, status: "visited" };
    }
    if (index === current) {
      return { id: String(index), label, percentageComplete: 50, status: "current" };
    }
    return { id: String(index), label, percentageComplete: 0, status: "unvisited" };
  });
}

function wizardItems(view) {
  const current = view === "connect" ? 0 : view === "settings" ? 1 : 2;
  return WIZARD_STEPS.map((label, index) => {
    if (index < current) return { id: String(index), label, percentageComplete: 100, status: "visited" };
    if (index === current) return { id: String(index), label, percentageComplete: 50, status: "current" };
    return { id: String(index), label, percentageComplete: 0, status: "unvisited" };
  });
}

function isConfigured(config) {
  if (!config) return false;
  // Seeded/sample installs (including those predating the setup flag) count as
  // configured; the wizard only gates a truly fresh installation.
  return config.setupComplete === true || Boolean(config.seeded);
}

function initialView(config) {
  return isConfigured(config) ? "hub" : "connect";
}

// Plain-text version of the article for pasting anywhere (editors, CMSs, email).
function stripMarkdown(markdown) {
  return String(markdown || "")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/^[-*]\s+/gm, "- ");
}

// Minimal readable rendering of the article body inside the draft viewer.
function MarkdownParagraphs({ markdown }) {
  const blocks = String(markdown || "").split(/\n{2,}/);
  return (
    <Stack space="space.100">
      {blocks.map((block, index) => {
        const trimmed = block.trim();
        if (!trimmed) return null;
        const heading = trimmed.match(/^#{1,4}\s+(.*)$/);
        if (heading) {
          return (
            <Heading key={index} as="h4" size="small">
              {heading[1]}
            </Heading>
          );
        }
        const clean = trimmed
          .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
          .replace(/^[-*]\s+/gm, "• ")
          .replace(/\*\*([^*]+)\*\*/g, "$1")
          .replace(/\*([^*]+)\*/g, "$1")
          .replace(/`([^`]+)`/g, "$1")
          .replace(/\n/g, " ");
        return <Text key={index}>{clean}</Text>;
      })}
    </Stack>
  );
}

const NICHE_PRESETS = [
  {
    label: "Technology",
    niche: "Enterprise AI and developer infrastructure",
    topics: [
      { label: "AI agents", keywords: ["AI agent", "agentic workflow"] },
      { label: "Cloud tooling", keywords: ["serverless", "cloud platform"] },
    ],
    excludeKeywords: ["crypto", "celebrity"],
  },
  {
    label: "Health",
    niche:
      "Healthcare, medicine, and life sciences — medical research breakthroughs, clinical practice, health policy, and hospital operations for clinicians and informed patients",
    topics: [
      { label: "Medical research", keywords: ["medical breakthrough", "clinical trial", "new study"] },
      { label: "Health policy", keywords: ["health policy", "healthcare regulation"] },
      { label: "Wellness", keywords: ["mental health research", "nutrition study"] },
    ],
    excludeKeywords: ["celebrity", "miracle cure"],
  },
  {
    label: "Finance & business",
    niche:
      "Business, markets, and finance — company earnings, market moves, fintech, startups, and economic policy for operators and investors",
    topics: [
      { label: "Earnings", keywords: ["earnings report", "quarterly results"] },
      { label: "Markets", keywords: ["stock market", "interest rates"] },
      { label: "Startups", keywords: ["startup funding", "venture capital"] },
    ],
    excludeKeywords: ["celebrity", "rumor"],
  },
  {
    label: "General news",
    niche: "Broad daily news — politics, science, culture, and major world events",
    topics: [
      { label: "World", keywords: ["breaking news", "world leaders"] },
      { label: "Science", keywords: ["science discovery", "space mission"] },
    ],
    excludeKeywords: ["celebrity gossip"],
  },
];

function configToForm(config) {
  return {
    publicationName: config.publicationName || "",
    niche: config.niche || "",
    projectKey: config.jiraProjectKey || "",
    spaceKey: config.confluenceSpaceKey || "",
    topicsText: (config.topics || [])
      .map((topic) => `${topic.label}: ${(topic.keywords || []).join(", ")}`)
      .join("\n"),
    excludeText: (config.excludeKeywords || []).join(", "),
    rssFeedsText: (config.rssFeeds || []).join("\n"),
    styleGuidePageId: config.styleGuidePageId || "",
    gateSelection: config.gates?.storySelection === "HUMAN",
    gateQa: config.gates?.qaFactCheck === "HUMAN",
    scheduleEnabled: config.schedule?.enabled === true,
    scheduleInterval: String(config.schedule?.intervalHours || 20),
    maxCandidates: String(config.maxCandidates || 3),
    freshnessHours: String(config.freshnessHours || 72),
    qaStrict: config.qa?.strict !== false,
    qaLoops: String(config.qa?.maxAutoLoops ?? 1),
    createProject: true,
  };
}

function App() {
  const [data, setData] = useState(null);
  const [projects, setProjects] = useState([]);
  const [spaces, setSpaces] = useState([]);
  const [memory, setMemory] = useState([]);
  const [form, setForm] = useState(null);
  const [view, setView] = useState(null);
  const [sessionIssueKey, setSessionIssueKey] = useState(null);
  const [expandedId, setExpandedId] = useState(null);
  const [tabIndex, setTabIndex] = useState(0);
  const [draftDetail, setDraftDetail] = useState(null);
  const [savedDetail, setSavedDetail] = useState(null);
  const [assigneeId, setAssigneeId] = useState("");
  const [discardArmed, setDiscardArmed] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // The desk only shows a cycle started in this session (or one still in
  // flight when the page loaded). A previous completed batch stays hidden
  // until the user presses Run news cycle again.
  const activeRun = data?.activeRun || null;
  const run = activeRun && sessionIssueKey === activeRun.issueKey ? activeRun : null;
  const isRunning = Boolean(run && RUNNING.includes(run.stage));
  // Candidates parked via Save for later leave the live cycle immediately.
  const visibleCandidates = (run?.candidates || []).filter(
    (candidate) => !(run.savedCandidateIds || []).includes(candidate.id)
  );
  const showRunButton =
    !run ||
    ["READY_TO_PUBLISH", "COMPLETE", "FAILED", "DISCARDED"].includes(run.stage) ||
    (run.stage === "AWAITING_SELECTION" && visibleCandidates.length === 0);

  async function refresh(resetForm = false) {
    const next = await invoke("getState");
    setData(next);
    if (resetForm || !form) setForm(configToForm(next.config));
    const entries = await invoke("getMemory");
    setMemory(entries || []);
    return next;
  }

  useEffect(() => {
    (async () => {
      try {
        const next = await refresh(true);
        setView(initialView(next.config));
        if (next.config.defaultAssigneeAccountId) setAssigneeId(next.config.defaultAssigneeAccountId);
        // Adopt a cycle that is still in flight; completed batches stay hidden.
        const active = next.activeRun;
        if (active && (RUNNING.includes(active.stage) || String(active.stage || "").startsWith("AWAITING"))) {
          setSessionIssueKey(active.issueKey);
        }
        const [projectList, spaceList] = await Promise.all([invoke("listProjects"), invoke("listSpaces")]);
        setProjects(Array.isArray(projectList) ? projectList : projectList.items || []);
        setSpaces(Array.isArray(spaceList) ? spaceList : spaceList.items || []);
      } catch (err) {
        setError(String(err?.message || err));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isRunning) return undefined;
    const timer = setInterval(() => {
      refresh(false).catch(() => {});
    }, 6000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, run?.stage]);

  async function call(name, payload) {
    setBusy(name);
    setError("");
    setNotice("");
    try {
      const result = await invoke(name, payload);
      await refresh(false);
      return result;
    } catch (err) {
      setError(String(err?.message || err));
      return null;
    } finally {
      setBusy("");
    }
  }

  const projectOptions = useMemo(
    () => projects.map((project) => ({ label: `${project.name} (${project.key})`, value: project.key })),
    [projects]
  );
  const spaceOptions = useMemo(
    () => spaces.map((space) => ({ label: `${space.name} (${space.key})`, value: space.key })),
    [spaces]
  );
  const selectedProject = projectOptions.find((option) => option.value === form?.projectKey) || null;
  const selectedSpace = spaceOptions.find((option) => option.value === form?.spaceKey) || null;
  const lastQa = run?.qaHistory?.[run.qaHistory.length - 1];

  if (!data || !form || !view) {
    return (
      <Stack space="space.200">
        <Spinner size="medium" />
        <Text>Loading the NewsWire desk...</Text>
      </Stack>
    );
  }

  async function copyText(text, label) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(`${label} copied to clipboard.`);
      return;
    } catch {
      // Fall through to the legacy path below.
    }
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.focus();
      area.select();
      const copied = document.execCommand("copy");
      area.remove();
      if (!copied) throw new Error("copy command refused");
      setNotice(`${label} copied to clipboard.`);
    } catch {
      setError("Clipboard blocked by the browser. Select the article text above and copy it manually.");
    }
  }

  async function openSaved(savedIssueKey) {
    setBusy("getSavedStory");
    setError("");
    try {
      const detail = await invoke("getSavedStory", { savedIssueKey });
      setSavedDetail(detail);
    } catch (err) {
      setError(String(err?.message || err));
    } finally {
      setBusy("");
    }
  }

  async function openDraft(issueKey) {
    setBusy("getDraft");
    setError("");
    try {
      const detail = await invoke("getRun", { issueKey });
      setDraftDetail(detail);
    } catch (err) {
      setError(String(err?.message || err));
    } finally {
      setBusy("");
    }
  }

  async function saveConnection() {
    const saved = await call("saveSettings", {
      jiraProjectKey: form.projectKey,
      confluenceSpaceKey: form.spaceKey,
    });
    if (saved) setView("settings");
  }

  async function finishSetup() {
    const saved = await call("saveSettings", {
      publicationName: form.publicationName,
      niche: form.niche,
      topicsText: form.topicsText,
      excludeText: form.excludeText,
      rssFeedsText: form.rssFeedsText,
      styleGuidePageId: form.styleGuidePageId,
      jiraProjectKey: form.projectKey,
      confluenceSpaceKey: form.spaceKey,
      gateSelection: form.gateSelection ? "HUMAN" : "AUTO",
      gateQa: form.gateQa ? "HUMAN" : "AUTO",
      scheduleEnabled: form.scheduleEnabled,
      scheduleIntervalHours: Number(form.scheduleInterval),
      maxCandidates: Number(form.maxCandidates),
      freshnessHours: Number(form.freshnessHours),
      qaStrict: form.qaStrict,
      qaLoops: Number(form.qaLoops),
      setupComplete: true,
    });
    if (saved) {
      setNotice("Newsroom configured. This is your editorial desk.");
      setView("hub");
      await refresh(true);
    }
  }

  const header = (
    <Box backgroundColor={{ light: "#14213D", dark: "#0B1526" }} padding="space.300">
      <Stack space="space.200">
        <Inline space="space.100" alignBlock="center">
          <Heading as="h1" size="xlarge" color="color.text.inverse">
            NewsWire
          </Heading>
          <Lozenge appearance="accent-red">Codegeist 2026</Lozenge>
        </Inline>
        <Text color="color.text.inverse" weight="semibold">
          The editorial desk that remembers.
        </Text>
        <Text color="color.text.inverse">
          Scout finds the stories, the QA Editor triages and verifies them claim by claim, Research cites its
          sources, and the Writer publishes in your house voice — Confluence is the memory, Jira is the audit trail.
        </Text>
      </Stack>
    </Box>
  );

  const alerts = (
    <>
      {error ? (
        <SectionMessage appearance="error" title="Something went wrong">
          {error}
        </SectionMessage>
      ) : null}
      {notice ? (
        <SectionMessage appearance="success" title="Done">
          {notice}
        </SectionMessage>
      ) : null}
    </>
  );

  // -------------------------------------------------------------------------
  // Wizard step 1: connect the newsroom
  // -------------------------------------------------------------------------
  if (view === "connect") {
    return (
      <Stack space="space.400">
        {header}
        {alerts}
        <Box backgroundColor="color.background.information.subtlest" padding="space.200">
          <ProgressTracker label="NewsWire setup progress" items={wizardItems(view)} />
        </Box>
        <Box backgroundColor="elevation.surface.sunken" padding="space.300">
          <Stack space="space.200">
            <Heading as="h2" size="medium">
              1. Connect the newsroom
            </Heading>
            <Text>Pick the Jira project for the editorial tickets and the Confluence space for the newsroom wiki.</Text>
            <Inline space="space.100">
              <Select
                options={projectOptions}
                value={selectedProject}
                placeholder="Jira project"
                onChange={(value) => setForm({ ...form, projectKey: value?.value || "" })}
              />
              <Select
                options={spaceOptions}
                value={selectedSpace}
                placeholder="Confluence space"
                onChange={(value) => setForm({ ...form, spaceKey: value?.value || "" })}
              />
            </Inline>
            {!data.config.seeded ? (
              <Stack space="space.100">
                <Inline space="space.100" alignBlock="center">
                  <Toggle
                    isChecked={form.createProject}
                    onChange={(event) => setForm({ ...form, createProject: event.target.checked })}
                  />
                  <Text>Create a dedicated NewsWire project (simple To Do → In Progress → Done workflow)</Text>
                </Inline>
                <LoadingButton
                  appearance="primary"
                  isLoading={busy === "seed"}
                  isDisabled={!form.projectKey && !form.createProject}
                  onClick={async () => {
                    const result = await call("seed", {
                      projectKey: form.projectKey,
                      spaceKey: form.spaceKey,
                      createProject: form.createProject,
                    });
                    if (result) {
                      setNotice(
                        `Demo newsroom seeded in project ${result.projectKey || form.projectKey}. Editorial ticket: ${result.issueKey}`
                      );
                      await refresh(true);
                    }
                  }}
                >
                  Seed demo newsroom
                </LoadingButton>
              </Stack>
            ) : (
              <Inline space="space.100" alignBlock="center">
                <Badge>Seeded</Badge>
                <Text>
                  Space {data.config.confluenceSpaceKey} · Project {data.config.jiraProjectKey}
                </Text>
              </Inline>
            )}
            <Inline space="space.100">
              <LoadingButton appearance="primary" isLoading={busy === "saveSettings"} isDisabled={!form.projectKey} onClick={saveConnection}>
                Remember settings
              </LoadingButton>
              {isConfigured(data.config) ? (
                <Button appearance="subtle" onClick={() => setView("hub")}>
                  Back to desk
                </Button>
              ) : null}
            </Inline>
          </Stack>
        </Box>
      </Stack>
    );
  }

  // -------------------------------------------------------------------------
  // Wizard step 2: newsroom settings
  // -------------------------------------------------------------------------
  if (view === "settings") {
    return (
      <Stack space="space.400">
        {header}
        {alerts}
        <Box backgroundColor="color.background.information.subtlest" padding="space.200">
          <ProgressTracker label="NewsWire setup progress" items={wizardItems(view)} />
        </Box>
        <Box backgroundColor="elevation.surface.sunken" padding="space.300">
          <Stack space="space.200">
            <Heading as="h2" size="medium">
              2. Newsroom settings
            </Heading>
            <Stack space="space.100">
              <Text>Start from a niche preset, then make it yours</Text>
              <Inline space="space.100">
                {NICHE_PRESETS.map((preset) => (
                  <Button
                    key={preset.label}
                    appearance="subtle"
                    onClick={() =>
                      setForm({
                        ...form,
                        niche: preset.niche,
                        topicsText: preset.topics
                          .map((topic) => `${topic.label}: ${topic.keywords.join(", ")}`)
                          .join("\n"),
                        excludeText: preset.excludeKeywords.join(", "),
                      })
                    }
                  >
                    {preset.label}
                  </Button>
                ))}
              </Inline>
            </Stack>
            <Stack space="space.100">
              <Text>Publication name</Text>
              <Textfield
                value={form.publicationName}
                placeholder="e.g. MedWire Daily"
                onChange={(event) => setForm({ ...form, publicationName: event.target.value })}
              />
            </Stack>
            <Stack space="space.100">
              <Text>Your niche (what this desk covers, and for whom)</Text>
              <TextArea
                value={form.niche}
                minimumRows={2}
                placeholder="e.g. Healthcare and life sciences — research breakthroughs, clinical practice, and health policy for clinicians"
                onChange={(event) => setForm({ ...form, niche: event.target.value })}
              />
            </Stack>
            <Stack space="space.100">
              <Text>Topics (one per line, `label: keyword, keyword`)</Text>
              <TextArea
                value={form.topicsText}
                minimumRows={4}
                onChange={(event) => setForm({ ...form, topicsText: event.target.value })}
              />
            </Stack>
            <Stack space="space.100">
              <Text>Exclude keywords (comma separated)</Text>
              <Textfield
                value={form.excludeText}
                onChange={(event) => setForm({ ...form, excludeText: event.target.value })}
              />
            </Stack>
            <Stack space="space.100">
              <Text>RSS feeds (one URL per line — fetched via reader, no API key)</Text>
              <TextArea
                value={form.rssFeedsText}
                minimumRows={2}
                placeholder={"https://techcrunch.com/feed/\nhttps://your-niche-blog.example/feed.xml"}
                onChange={(event) => setForm({ ...form, rssFeedsText: event.target.value })}
              />
            </Stack>
            <Stack space="space.100">
              <Text>Style guide Confluence page ID</Text>
              <Textfield
                value={form.styleGuidePageId}
                onChange={(event) => setForm({ ...form, styleGuidePageId: event.target.value })}
              />
            </Stack>
            <Inline space="space.300">
              <Inline space="space.100" alignBlock="center">
                <Text>Human story selection</Text>
                <Toggle
                  isChecked={form.gateSelection}
                  onChange={(event) => setForm({ ...form, gateSelection: event.target.checked })}
                />
              </Inline>
              <Inline space="space.100" alignBlock="center">
                <Text>Human QA sign-off</Text>
                <Toggle
                  isChecked={form.gateQa}
                  onChange={(event) => setForm({ ...form, gateQa: event.target.checked })}
                />
              </Inline>
              <Inline space="space.100" alignBlock="center">
                <Text>Scheduled cycle</Text>
                <Toggle
                  isChecked={form.scheduleEnabled}
                  onChange={(event) => setForm({ ...form, scheduleEnabled: event.target.checked })}
                />
              </Inline>
            </Inline>
            <Inline space="space.200" alignBlock="start">
              <Stack space="space.050">
                <Text>Schedule cadence</Text>
                <Select
                  options={[
                    { label: "Twice daily", value: "10" },
                    { label: "Daily", value: "20" },
                    { label: "Weekly", value: "168" },
                  ]}
                  value={
                    [
                      { label: "Twice daily", value: "10" },
                      { label: "Daily", value: "20" },
                      { label: "Weekly", value: "168" },
                    ].find((option) => option.value === String(form.scheduleInterval)) || null
                  }
                  onChange={(value) => setForm({ ...form, scheduleInterval: value?.value || "20" })}
                />
              </Stack>
              <Stack space="space.050">
                <Text>Stories per cycle (1–5)</Text>
                <Textfield
                  value={form.maxCandidates}
                  onChange={(event) => setForm({ ...form, maxCandidates: event.target.value })}
                />
              </Stack>
              <Stack space="space.050">
                <Text>Freshness window (hours)</Text>
                <Textfield
                  value={form.freshnessHours}
                  onChange={(event) => setForm({ ...form, freshnessHours: event.target.value })}
                />
              </Stack>
            </Inline>
            <Inline space="space.200" alignBlock="start">
              <Inline space="space.100" alignBlock="center">
                <Text>Strict QA (block unverified claims)</Text>
                <Toggle
                  isChecked={form.qaStrict}
                  onChange={(event) => setForm({ ...form, qaStrict: event.target.checked })}
                />
              </Inline>
              <Stack space="space.050">
                <Text>Auto-revision loops before human escalation</Text>
                <Select
                  options={[
                    { label: "0 — escalate immediately", value: "0" },
                    { label: "1 loop", value: "1" },
                    { label: "2 loops", value: "2" },
                  ]}
                  value={
                    [
                      { label: "0 — escalate immediately", value: "0" },
                      { label: "1 loop", value: "1" },
                      { label: "2 loops", value: "2" },
                    ].find((option) => option.value === String(form.qaLoops)) || null
                  }
                  onChange={(value) => setForm({ ...form, qaLoops: value?.value || "1" })}
                />
              </Stack>
            </Inline>
            <Inline space="space.100">
              <Button onClick={() => setView("connect")}>Back</Button>
              <LoadingButton appearance="primary" isLoading={busy === "saveSettings"} onClick={finishSetup}>
                Finish setup — go to editorial desk
              </LoadingButton>
            </Inline>
          </Stack>
        </Box>
      </Stack>
    );
  }

  // -------------------------------------------------------------------------
  // Hub tab contents (dashboard / drafts / saved / summary derive from state)
  // -------------------------------------------------------------------------
  const runsList = data.runs || [];
  const savedList = data.savedStories || [];
  const draftsList = runsList.filter((entry) => entry.finalPageId);
  // Completed drafts leave the Drafts tab (whether closed in Jira directly
  // or via Mark complete here); Dashboard/funnel history still counts them.
  const visibleDrafts = draftsList.filter((entry) => entry.jiraCategory !== "done");
  const latestDraft = draftsList[0] || null;
  const memoryCounts = {
    approved: memory.filter((entry) => entry.decision === "APPROVED").length,
    rejected: memory.filter((entry) => entry.decision === "REJECTED").length,
    saved: memory.filter((entry) => entry.decision === "SAVED").length,
  };

  const statTile = (label, value) => (
    <Box backgroundColor="elevation.surface.sunken" padding="space.200">
      <Stack space="space.050">
        <Heading as="h3" size="xlarge">
          {String(value)}
        </Heading>
        <Text>{label}</Text>
      </Stack>
    </Box>
  );

  const qaTotals = runsList.reduce(
    (acc, entry) => ({ checks: acc.checks + (entry.qaChecks || 0), passes: acc.passes + (entry.qaPasses || 0) }),
    { checks: 0, passes: 0 }
  );
  const qaPassRate = qaTotals.checks ? qaTotals.passes / qaTotals.checks : null;
  const coverageValues = runsList.map((entry) => entry.avgCoverage).filter((value) => typeof value === "number");
  const avgCoverage = coverageValues.length
    ? coverageValues.reduce((sum, value) => sum + value, 0) / coverageValues.length
    : null;
  const funnelSteps = [
    { label: "Cycles started", value: runsList.length },
    { label: "Stories triaged", value: runsList.filter((entry) => entry.candidates > 0).length },
    { label: "Drafts produced", value: draftsList.length },
    { label: "Ready to publish", value: draftsList.filter((entry) => entry.jiraCategory !== "done").length },
    { label: "Completed in Jira", value: runsList.filter((entry) => entry.jiraCategory === "done").length },
  ];

  const dashboardContent = (
    <Stack space="space.200">
      <Inline space="space.200">
        {statTile("Cycles run", runsList.length)}
        {statTile("Drafts ready", draftsList.length)}
        {statTile("Saved for later", savedList.length)}
        {statTile("Memory decisions", memory.length)}
      </Inline>

      <Box backgroundColor="elevation.surface.sunken" padding="space.200">
        <Stack space="space.100">
          <Heading as="h3" size="small">
            Pipeline funnel
          </Heading>
          {funnelSteps.map((step) => (
            <Stack key={step.label} space="space.025">
              <Inline space="space.100" alignBlock="center">
                <Text>{step.label}</Text>
                <Lozenge appearance="information">{step.value}</Lozenge>
              </Inline>
              <ProgressBar
                value={runsList.length ? step.value / runsList.length : 0}
                ariaLabel={`${step.label}: ${step.value} of ${runsList.length} cycles`}
              />
            </Stack>
          ))}
          {avgCoverage !== null ? (
            <Text>Average related coverage per candidate: {avgCoverage.toFixed(1)} articles (momentum signal)</Text>
          ) : null}
        </Stack>
      </Box>

      <Box backgroundColor="elevation.surface.sunken" padding="space.200">
        <Stack space="space.100">
          <Heading as="h3" size="small">
            QA verification quality
          </Heading>
          {qaPassRate !== null ? (
            <>
              <Heading as="h4" size="medium">
                {Math.round(qaPassRate * 100)}% of checked claims passed
              </Heading>
              <ProgressBar appearance="success" value={qaPassRate} ariaLabel={`${qaTotals.passes} of ${qaTotals.checks} claims passed verification`} />
              <Text>
                {qaTotals.passes} of {qaTotals.checks} claims verified across all cycles. Every failure was either
                auto-revised once or escalated to a human editor.
              </Text>
            </>
          ) : (
            <Text>No QA checks recorded yet. Run a news cycle to see verification quality here.</Text>
          )}
        </Stack>
      </Box>

      <Box backgroundColor="color.background.success.subtlest" padding="space.200">
        <Stack space="space.100">
          <Heading as="h3" size="small">
            Latest draft
          </Heading>
          {latestDraft ? (
            <>
              <Heading as="h4" size="medium">
                {latestDraft.headline || "Untitled draft"}
              </Heading>
              <Inline space="space.100" alignBlock="center">
                <Lozenge>{latestDraft.issueKey}</Lozenge>
                <Lozenge appearance={stageAppearance(displayStage(latestDraft))}>{displayStage(latestDraft)}</Lozenge>
                <Text>Confluence page {latestDraft.finalPageId}</Text>
                <Text>Updated {latestDraft.updatedAt}</Text>
                <Button
                  appearance="subtle"
                  onClick={() => {
                    setTabIndex(2);
                    openDraft(latestDraft.issueKey);
                  }}
                >
                  View draft
                </Button>
              </Inline>
            </>
          ) : (
            <Text>No drafts yet. Run a news cycle and approve a story to create the first one.</Text>
          )}
        </Stack>
      </Box>

      <Box backgroundColor="elevation.surface.sunken" padding="space.200">
        <Stack space="space.100">
          <Heading as="h3" size="small">
            Latest saved for later
          </Heading>
          {savedList.length === 0 ? (
            <Text>Nothing saved yet. Expand a candidate card and choose Save for later.</Text>
          ) : (
            savedList.slice(0, 5).map((story) => (
              <Inline key={story.key} space="space.100" alignBlock="center">
                <Lozenge>{story.key}</Lozenge>
                <Lozenge appearance="moved">{story.status}</Lozenge>
                <Text>{story.summary}</Text>
              </Inline>
            ))
          )}
        </Stack>
      </Box>

      <Box backgroundColor="elevation.surface.sunken" padding="space.200">
        <Stack space="space.100">
          <Heading as="h3" size="small">
            Recent cycles
          </Heading>
          {runsList.length === 0 ? (
            <Text>No cycles yet.</Text>
          ) : (
            runsList.slice(0, 5).map((entry) => (
              <Inline key={entry.issueKey} space="space.100" alignBlock="center">
                <Text>{entry.issueKey}</Text>
                <Lozenge appearance={stageAppearance(displayStage(entry))}>{displayStage(entry)}</Lozenge>
                <Text>{entry.candidates} candidates</Text>
                <Text>Updated {entry.updatedAt}</Text>
              </Inline>
            ))
          )}
        </Stack>
      </Box>
    </Stack>
  );

  const draftsContent = draftDetail ? (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center">
        <Button appearance="subtle" iconBefore="arrow-left" onClick={() => setDraftDetail(null)}>
          Back to drafts
        </Button>
        <Lozenge>{draftDetail.issueKey}</Lozenge>
        <Lozenge appearance={stageAppearance(draftDetail.stage)}>{draftDetail.stage}</Lozenge>
      </Inline>

      {draftDetail.package ? (
        <Stack space="space.200">
          <Stack space="space.100">
            <Heading as="h2" size="large">
              {draftDetail.package.headline}
            </Heading>
            {draftDetail.package.deck ? <Text>{draftDetail.package.deck}</Text> : null}
            {draftDetail.package.metaDescription ? <Text>{draftDetail.package.metaDescription}</Text> : null}
            {draftDetail.package.tags?.length ? (
              <Inline space="space.050" alignBlock="center">
                {draftDetail.package.tags.map((tag) => (
                  <Lozenge key={tag} appearance="information">
                    {tag}
                  </Lozenge>
                ))}
              </Inline>
            ) : null}
          </Stack>

          <Box backgroundColor="elevation.surface.sunken" padding="space.300">
            <MarkdownParagraphs markdown={draftDetail.package.markdown} />
          </Box>

          <Inline space="space.100">
            <Button appearance="primary" onClick={() => copyText(draftDetail.package.html, "HTML")}>
              Copy HTML
            </Button>
            <Button onClick={() => copyText(stripMarkdown(draftDetail.package.markdown), "Text")}>Copy Text</Button>
            <Button onClick={() => copyText(draftDetail.package.markdown, "Markdown")}>Copy Markdown</Button>
          </Inline>

          {draftDetail.stage === "READY_TO_PUBLISH" ? (
            <LoadingButton
              isLoading={busy === "markRunComplete"}
              iconBefore="check-circle"
              onClick={async () => {
                const result = await call("markRunComplete", { issueKey: draftDetail.issueKey });
                if (result?.ok) {
                  setNotice(`${draftDetail.issueKey} marked complete in Jira.`);
                  setDraftDetail(null);
                }
              }}
            >
              Mark complete
            </LoadingButton>
          ) : null}
          {draftDetail.stage === "COMPLETE" ? (
            <SectionMessage appearance="success" title="Complete">
              This article is closed in Jira.
            </SectionMessage>
          ) : null}

          <Text>
            Confluence draft page {draftDetail.finalPageId}
            {draftDetail.briefPageId ? ` · Brief page ${draftDetail.briefPageId}` : ""}
          </Text>
        </Stack>
      ) : (
        <Text>This cycle has not produced a publication package yet.</Text>
      )}
    </Stack>
  ) : (
    <Stack space="space.200">
      {visibleDrafts.length === 0 ? (
        <SectionMessage appearance="information" title="No drafts yet">
          Completed cycles produce Confluence drafts, which appear here until marked complete.
        </SectionMessage>
      ) : (
        visibleDrafts.map((draft) => (
          <Box key={draft.issueKey} backgroundColor="color.background.success.subtlest" padding="space.200">
            <Stack space="space.100">
              <Heading as="h3" size="small">
                {draft.headline || "Untitled draft"}
              </Heading>
              <Inline space="space.100" alignBlock="center">
                <Lozenge>{draft.issueKey}</Lozenge>
                <Lozenge appearance={stageAppearance(displayStage(draft))}>{displayStage(draft)}</Lozenge>
              </Inline>
              <Text>
                Confluence draft page {draft.finalPageId}
                {draft.briefPageId ? ` · Brief page ${draft.briefPageId}` : ""} · Updated {draft.updatedAt}
              </Text>
              <Inline space="space.100">
                <LoadingButton
                  appearance="primary"
                  isLoading={busy === "getDraft"}
                  iconBefore="document"
                  onClick={() => openDraft(draft.issueKey)}
                >
                  View draft
                </LoadingButton>
              </Inline>
            </Stack>
          </Box>
        ))
      )}
    </Stack>
  );

  const savedContent = savedDetail ? (
    <Stack space="space.200">
      <Inline space="space.100" alignBlock="center">
        <Button appearance="subtle" iconBefore="arrow-left" onClick={() => setSavedDetail(null)}>
          Back to saved topics
        </Button>
        <Lozenge>{savedDetail.savedIssueKey}</Lozenge>
        {savedDetail.status ? <Lozenge appearance="moved">{savedDetail.status}</Lozenge> : null}
        {savedDetail.score ? <Lozenge appearance="information">{savedDetail.score.total}</Lozenge> : null}
      </Inline>

      <Stack space="space.100">
        <Heading as="h2" size="large">
          {savedDetail.candidate?.title}
        </Heading>
        <Box backgroundColor="elevation.surface.sunken" padding="space.200">
          <Stack space="space.100">
            <Text>{savedDetail.candidate?.summary}</Text>
            {savedDetail.candidate?.sourceUrl ? (
              <Inline space="space.050" alignBlock="center">
                <Text>Source:</Text>
                <Link href={savedDetail.candidate.sourceUrl} openNewTab>
                  {savedDetail.candidate.sourceName || "Source"}
                </Link>
              </Inline>
            ) : null}
            {savedDetail.score?.rationale ? <Text>{savedDetail.score.rationale}</Text> : null}
            <Text>
              Saved {savedDetail.savedAt || ""}
              {savedDetail.fromIssueKey ? ` · From cycle ${savedDetail.fromIssueKey}` : ""}
            </Text>
          </Stack>
        </Box>
      </Stack>

      <Inline space="space.100" alignBlock="center">
        <LoadingButton
          appearance="primary"
          iconBefore="send"
          isLoading={busy === "runSavedTopic"}
          onClick={async () => {
            const started = await call("runSavedTopic", {
              savedIssueKey: savedDetail.savedIssueKey,
              assigneeAccountId: assigneeId || undefined,
            });
            if (started?.issueKey) {
              setSessionIssueKey(started.issueKey);
              setSavedDetail(null);
              setTabIndex(1);
              setNotice(`Cycle ${started.issueKey} started from saved topic ${savedDetail.savedIssueKey}.`);
            }
          }}
        >
          Run this topic
        </LoadingButton>
        <Text>Starts a new cycle at Research — Scout and Triage are skipped; you already chose this story.</Text>
      </Inline>
    </Stack>
  ) : (
    <Stack space="space.200">
      {savedList.length === 0 ? (
        <SectionMessage appearance="information" title="Nothing saved for later">
          Expand a candidate card during a cycle and choose Save for later. Saved stories
          appear here and in your project&apos;s To Do column with label newswire-saved-for-later.
        </SectionMessage>
      ) : (
        savedList.map((story) => (
          <Box key={story.key} backgroundColor="elevation.surface.sunken" padding="space.200">
            <Stack space="space.100">
              <Heading as="h3" size="small">
                {story.summary}
              </Heading>
              <Inline space="space.100" alignBlock="center">
                <Lozenge>{story.key}</Lozenge>
                <Lozenge appearance="moved">{story.status}</Lozenge>
                <Lozenge appearance="information">newswire-saved-for-later</Lozenge>
              </Inline>
              <Text>Saved {story.created}</Text>
              <Inline space="space.100">
                <LoadingButton
                  appearance="primary"
                  isLoading={busy === "getSavedStory"}
                  iconBefore="document"
                  onClick={() => openSaved(story.key)}
                >
                  View topic
                </LoadingButton>
              </Inline>
            </Stack>
          </Box>
        ))
      )}
    </Stack>
  );

  const totalDecisions = Math.max(1, memoryCounts.approved + memoryCounts.rejected + memoryCounts.saved);
  const summaryContent = (
    <Stack space="space.200">
      <Inline space="space.200">
        {statTile("Approved", memoryCounts.approved)}
        {statTile("Rejected", memoryCounts.rejected)}
        {statTile("Saved for later", memoryCounts.saved)}
      </Inline>
      <Stack space="space.100">
        <Text>Approved share</Text>
        <ProgressBar
          appearance="success"
          value={memoryCounts.approved / totalDecisions}
          ariaLabel={`${memoryCounts.approved} approved decisions`}
        />
        <Text>Rejected share</Text>
        <ProgressBar value={memoryCounts.rejected / totalDecisions} ariaLabel={`${memoryCounts.rejected} rejected decisions`} />
        <Text>Saved share</Text>
        <ProgressBar value={memoryCounts.saved / totalDecisions} ariaLabel={`${memoryCounts.saved} saved decisions`} />
      </Stack>
      <Box backgroundColor="elevation.surface.sunken" padding="space.200">
        <Stack space="space.200">
          <Heading as="h3" size="small">
            Decision log
          </Heading>
          <Text>Scout reads this before every search. Approved and rejected ideas both count.</Text>
          {memory.length === 0 ? (
            <Text>Nothing remembered yet.</Text>
          ) : (
            memory.slice(0, 20).map((entry, index) => (
              <Stack key={`${entry.title}-${index}`} space="space.025">
                <Inline space="space.100" alignBlock="start">
                  <Lozenge appearance={entry.decision === "APPROVED" ? "success" : entry.decision === "SAVED" ? "moved" : "removed"}>
                    {entry.decision}
                  </Lozenge>
                  <Text>{entry.title}</Text>
                </Inline>
                <Text>{entry.reason}</Text>
              </Stack>
            ))
          )}
        </Stack>
      </Box>
    </Stack>
  );

  // -------------------------------------------------------------------------
  // Hub: the editorial desk
  // -------------------------------------------------------------------------
  return (
    <Stack space="space.400">
      {header}
      {alerts}

      <Inline space="space.100" alignBlock="center" alignInline="end">
        <UserPicker
          label="Assign to"
          name="assignee"
          placeholder="Select user"
          defaultValue={assigneeId || undefined}
          onChange={(value) => {
            // UI Kit emits a user object whose account ID lives in `id`.
            const picked = Array.isArray(value) ? value[0] : value;
            setAssigneeId(
              typeof picked === "string" ? picked : picked?.id || picked?.value || picked?.accountId || ""
            );
          }}
        />
        <Button appearance="subtle" iconBefore="settings" onClick={() => setView("connect")}>
          Settings
        </Button>
        {showRunButton ? (
          <LoadingButton
            appearance="primary"
            iconBefore="send"
            isLoading={busy === "startRun"}
            isDisabled={!data.config.jiraProjectKey}
            onClick={async () => {
              const started = await call("startRun", {
                projectKey: data.config.jiraProjectKey,
                assigneeAccountId: assigneeId || undefined,
              });
              if (started) {
                setSessionIssueKey(started.issueKey);
                setTabIndex(1);
                setNotice(`Cycle started on ${started.issueKey}.`);
              }
            }}
          >
            Run news cycle
          </LoadingButton>
        ) : null}
      </Inline>

      <Tabs id="newswire-hub" selected={tabIndex} onChange={(index) => setTabIndex(index)}>
        <TabList>
          <Tab>Dashboard</Tab>
          <Tab>News Cycle</Tab>
          <Tab>Drafts</Tab>
          <Tab>Saved For Later</Tab>
          <Tab>Editorial Summary</Tab>
        </TabList>

        <TabPanel>{dashboardContent}</TabPanel>

        <TabPanel>
      {!run ? (
        <SectionMessage appearance="information" title="No cycle yet">
          Press Run news cycle at the top. Nothing runs until you ask for it.
        </SectionMessage>
      ) : (
        <Stack space="space.200">
          <Inline space="space.100" alignBlock="center">
            <Text>{run.issueKey}</Text>
            <Lozenge appearance={stageAppearance(run.stage)}>{run.stage}</Lozenge>
            <Text>Updated {run.updatedAt}</Text>
            {run.stage === "AWAITING_SELECTION" ? (
              discardArmed ? (
                <>
                  <LoadingButton
                    appearance="danger"
                    isLoading={busy === "discardCycle"}
                    onClick={async () => {
                      const result = await call("discardCycle", { issueKey: run.issueKey });
                      setDiscardArmed(false);
                      if (result) {
                        setNotice(
                          `Cycle discarded. ${result.discardedCount} ${
                            result.discardedCount === 1 ? "story" : "stories"
                          } rejected and logged to editorial memory.`
                        );
                      }
                    }}
                  >
                    Confirm discard
                  </LoadingButton>
                  <Button appearance="subtle" onClick={() => setDiscardArmed(false)}>
                    Cancel
                  </Button>
                </>
              ) : (
                <Button appearance="danger" iconBefore="trash" onClick={() => setDiscardArmed(true)}>
                  Discard cycle
                </Button>
              )
            ) : null}
          </Inline>

          {!["FAILED", "DISCARDED"].includes(run.stage) ? (
            <Box backgroundColor="color.background.information.subtlest" padding="space.200">
              <ProgressTracker label="Editorial pipeline progress" items={trackerItems(run.stage)} />
            </Box>
          ) : null}

          {isRunning ? (
            <Inline space="space.100" alignBlock="center">
              <Spinner size="medium" label="NewsWire is working" />
              <Text>Working… {run.stage}</Text>
            </Inline>
          ) : null}
          {isRunning ? <ProgressBar isIndeterminate ariaLabel={`NewsWire is working: ${run.stage}`} /> : null}

          {run.stage === "FAILED" ? (
            <SectionMessage appearance="error" title="News cycle failed">
              {run.error || "Something went wrong during this cycle. Check the app logs for details."}
            </SectionMessage>
          ) : null}

          {run.stage === "DISCARDED" ? (
            <SectionMessage appearance="warning" title="Cycle discarded">
              {`${run.discardedCandidateIds?.length || 0} remaining ${
                (run.discardedCandidateIds?.length || 0) === 1 ? "story" : "stories"
              } rejected and logged to editorial memory so Scout won't re-pitch ${
                (run.discardedCandidateIds?.length || 0) === 1 ? "it" : "them"
              }. Press Run news cycle at the top to start over.`}
            </SectionMessage>
          ) : null}

          {run.selectedCandidateId && run.stage !== "AWAITING_SELECTION" && !run.package ? (
            <Inline space="space.100" alignBlock="center">
              <Lozenge appearance="discovery">Selected</Lozenge>
              <Text>{run.candidates?.find((c) => c.id === run.selectedCandidateId)?.title || ""}</Text>
            </Inline>
          ) : null}

          {run.stage === "AWAITING_SELECTION" && visibleCandidates.length === 0 ? (
            <SectionMessage appearance="information" title="All candidates saved for later">
              Every story from this cycle is parked on the board. Press Run news cycle to start a fresh slate.
            </SectionMessage>
          ) : null}

          {run.stage === "AWAITING_SELECTION" && visibleCandidates.length ? (
            <Inline space="space.200" shouldWrap>
              {visibleCandidates.map((candidate) => {
                const score = run.triage?.scores?.find((item) => item.candidateId === candidate.id);
                const isRecommended = run.recommendedId === candidate.id;
                const isSelected = run.selectedCandidateId === candidate.id;
                return (
                  <Box
                    key={candidate.id}
                    padding="space.200"
                    xcss={{
                      width: "330px",
                      borderWidth: "2px",
                      borderStyle: "solid",
                      borderColor: isRecommended ? "color.border.success" : "color.border.information",
                      borderRadius: "border.radius.200",
                      backgroundColor: "elevation.surface.sunken",
                    }}
                  >
                    <Stack space="space.100">
                      <Stack alignInline="end">
                        <Lozenge appearance={isRecommended ? "success" : "information"}>
                          {score ? String(score.total) : candidate.id}
                        </Lozenge>
                      </Stack>
                      <Heading as="h3" size="small">
                        {candidate.title}
                      </Heading>
                      <Inline space="space.100" alignBlock="center">
                        <Lozenge>{candidate.id}</Lozenge>
                        {isRecommended ? <Lozenge appearance="success">QA pick</Lozenge> : null}
                        {isSelected ? <Lozenge appearance="discovery">Selected</Lozenge> : null}
                      </Inline>
                      {expandedId === candidate.id ? (
                        <Stack space="space.100">
                          <Text>{candidate.summary}</Text>
                          <Inline space="space.050" alignBlock="center">
                            <Text>Source:</Text>
                            <Link href={candidate.sourceUrl} openNewTab>
                              {candidate.sourceName || "Source"}
                            </Link>
                          </Inline>
                          {score ? <Text>{score.rationale}</Text> : null}
                          <Inline space="space.100">
                            {run.stage === "AWAITING_SELECTION" ? (
                              <Button
                                appearance={isRecommended ? "primary" : "default"}
                                onClick={() => call("selectCandidate", { issueKey: run.issueKey, candidateId: candidate.id })}
                              >
                                Select this story
                              </Button>
                            ) : null}
                            <LoadingButton
                              isLoading={busy === "saveCandidateForLater"}
                              iconBefore="bookmark"
                              onClick={async () => {
                                const saved = await call("saveCandidateForLater", {
                                  issueKey: run.issueKey,
                                  candidateId: candidate.id,
                                });
                                if (saved?.savedIssueKey) {
                                  setNotice(
                                    `Saved for later as ${saved.savedIssueKey} — in To Do with label newswire-saved-for-later.`
                                  );
                                }
                              }}
                            >
                              Save for later
                            </LoadingButton>
                          </Inline>
                        </Stack>
                      ) : (
                        <Button
                          appearance="subtle"
                          iconBefore="chevron-down"
                          onClick={() => setExpandedId(candidate.id)}
                        >
                          Details
                        </Button>
                      )}
                      {expandedId === candidate.id ? (
                        <Button appearance="subtle" onClick={() => setExpandedId(null)}>
                          Hide details
                        </Button>
                      ) : null}
                    </Stack>
                  </Box>
                );
              })}
            </Inline>
          ) : null}

          {!run.package && lastQa ? (
            <Stack space="space.100">
              <Heading as="h3" size="small">
                QA verification matrix (attempt {lastQa.attempt})
              </Heading>
              <Inline space="space.100" alignBlock="center">
                <Lozenge appearance={lastQa.verdict === "APPROVED" ? "success" : "removed"}>{lastQa.verdict}</Lozenge>
                <Text>{lastQa.rows?.length || 0} claims checked</Text>
                <Lozenge appearance="success">
                  {(lastQa.rows || []).filter((row) => row.status === "PASS").length} pass
                </Lozenge>
                <Lozenge appearance="removed">
                  {(lastQa.rows || []).filter((row) => row.status === "FAIL").length} fail
                </Lozenge>
                <Lozenge appearance="moved">
                  {(lastQa.rows || []).filter((row) => row.status === "UNVERIFIED").length} unverified
                </Lozenge>
              </Inline>
              <ProgressBar
                appearance={lastQa.verdict === "APPROVED" ? "success" : "default"}
                value={
                  (lastQa.rows || []).length
                    ? (lastQa.rows || []).filter((row) => row.status === "PASS").length / (lastQa.rows || []).length
                    : 0
                }
                ariaLabel="Share of claims that passed verification"
              />
              {lastQa.rows?.map((row) => (
                <Inline key={row.id} space="space.100" alignBlock="center">
                  <Lozenge appearance={statusAppearance(row.status)}>{row.status}</Lozenge>
                  <Text>
                    {row.id}: {row.claim}
                  </Text>
                  <Text>{row.reason}</Text>
                </Inline>
              ))}
            </Stack>
          ) : null}

          {run.stage === "AWAITING_QA_SIGNOFF" ? (
            <ButtonGroup>
              <Button appearance="primary" onClick={() => call("approveQa", { issueKey: run.issueKey, decision: "approve" })}>
                Approve and send to Writer
              </Button>
              <Button onClick={() => call("approveQa", { issueKey: run.issueKey, decision: "request-changes" })}>
                Request more research
              </Button>
            </ButtonGroup>
          ) : null}

          {run.package ? (
            <Box backgroundColor="color.background.success.subtlest" padding="space.200">
              <Stack space="space.100">
                <Heading as="h3" size="small">
                  Publication package
                </Heading>
                <Heading as="h4" size="medium">
                  {run.package.headline}
                </Heading>
                <Text>{run.package.metaDescription}</Text>
                <CodeBlock text={run.package.html} language="html" />
                <Inline space="space.100">
                  <Button appearance="primary" onClick={() => copyText(run.package.html, "HTML")}>
                    Copy HTML
                  </Button>
                  <Button onClick={() => copyText(stripMarkdown(run.package.markdown), "Text")}>Copy Text</Button>
                  <Button onClick={() => copyText(run.package.markdown, "Markdown")}>Copy Markdown</Button>
                </Inline>
                {run.stage === "READY_TO_PUBLISH" ? (
                  <LoadingButton
                    isLoading={busy === "markRunComplete"}
                    iconBefore="check-circle"
                    onClick={async () => {
                      const result = await call("markRunComplete", { issueKey: run.issueKey });
                      if (result?.ok) setNotice(`${run.issueKey} marked complete in Jira.`);
                    }}
                  >
                    Mark complete
                  </LoadingButton>
                ) : null}
                {run.stage === "COMPLETE" ? (
                  <SectionMessage appearance="success" title="Complete">
                    This article is closed in Jira.
                  </SectionMessage>
                ) : null}
              </Stack>
            </Box>
          ) : null}

          {run.briefPageId ? <Text>Research brief page: {run.briefPageId}</Text> : null}
          {run.finalPageId ? <Text>Publication draft page: {run.finalPageId}</Text> : null}
        </Stack>
      )}
        </TabPanel>

        <TabPanel>{draftsContent}</TabPanel>
        <TabPanel>{savedContent}</TabPanel>
        <TabPanel>{summaryContent}</TabPanel>
      </Tabs>
    </Stack>
  );
}

// UI Kit frontends must be mounted through ForgeReconciler; a default export
// alone renders nothing.
ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
