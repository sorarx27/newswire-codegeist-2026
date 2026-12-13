import React, { useEffect, useMemo, useState } from "react";
import { invoke } from "@forge/bridge";
import ForgeReconciler, {
  Badge,
  Button,
  ButtonGroup,
  CodeBlock,
  Heading,
  Inline,
  LoadingButton,
  Lozenge,
  SectionMessage,
  Select,
  Spinner,
  Stack,
  Text,
  TextArea,
  Textfield,
  Toggle,
} from "@forge/react";

const RUNNING = ["SCOUTING", "TRIAGE", "RESEARCHING", "VERIFYING", "WRITING"];

function stageAppearance(stage) {
  if (stage === "READY_TO_PUBLISH") return "success";
  if (stage === "FAILED") return "removed";
  if (String(stage || "").startsWith("AWAITING")) return "moved";
  return "inprogress";
}

function statusAppearance(status) {
  if (status === "PASS") return "success";
  if (status === "FAIL") return "removed";
  return "moved";
}

function configToForm(config) {
  return {
    projectKey: config.jiraProjectKey || "",
    spaceKey: config.confluenceSpaceKey || "",
    topicsText: (config.topics || [])
      .map((topic) => `${topic.label}: ${(topic.keywords || []).join(", ")}`)
      .join("\n"),
    excludeText: (config.excludeKeywords || []).join(", "),
    styleGuidePageId: config.styleGuidePageId || "",
    gateSelection: config.gates?.storySelection === "HUMAN",
    gateQa: config.gates?.qaFactCheck === "HUMAN",
    scheduleEnabled: config.schedule?.enabled === true,
  };
}

function App() {
  const [data, setData] = useState(null);
  const [projects, setProjects] = useState([]);
  const [spaces, setSpaces] = useState([]);
  const [memory, setMemory] = useState([]);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const run = data?.activeRun || null;

  async function refresh(resetForm = false) {
    const next = await invoke("getState");
    setData(next);
    if (resetForm || !form) setForm(configToForm(next.config));
    const entries = await invoke("getMemory");
    setMemory(entries || []);
  }

  useEffect(() => {
    (async () => {
      try {
        await refresh(true);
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
    if (!run || !RUNNING.includes(run.stage)) return undefined;
    const timer = setInterval(() => {
      refresh(false).catch(() => {});
    }, 6000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run?.stage]);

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
  // UI Kit Select values are option objects, not raw strings.
  const selectedProject = projectOptions.find((option) => option.value === form.projectKey) || null;
  const selectedSpace = spaceOptions.find((option) => option.value === form.spaceKey) || null;
  const lastQa = run?.qaHistory?.[run.qaHistory.length - 1];

  if (!data || !form) {
    return (
      <Stack space="space.200">
        <Spinner size="medium" />
        <Text>Loading the NewsWire desk...</Text>
      </Stack>
    );
  }

  async function copyPackage() {
    try {
      await navigator.clipboard.writeText(run.package.html);
      setNotice("HTML copied. Paste it into WordPress.");
    } catch {
      setError("Clipboard blocked. Select the HTML block and copy it manually.");
    }
  }

  return (
    <Stack space="space.400">
      <Inline space="space.100" alignBlock="center">
        <Heading as="h1">NewsWire</Heading>
        <Lozenge appearance="new">Codegeist 2026</Lozenge>
      </Inline>
      <Text>The editorial desk that remembers. Scout, QA, Research and Writer run on Forge.</Text>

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

      <Stack space="space.200">
        <Heading as="h2">1. Connect the newsroom</Heading>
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
          <LoadingButton
            appearance="primary"
            isLoading={busy === "seed"}
            isDisabled={!form.projectKey}
            onClick={async () => {
              const result = await call("seed", { projectKey: form.projectKey, spaceKey: form.spaceKey });
              if (result) {
                setNotice(`Demo newsroom seeded. Editorial ticket: ${result.issueKey}`);
                await refresh(true);
              }
            }}
          >
            Seed demo newsroom
          </LoadingButton>
        ) : (
          <Inline space="space.100" alignBlock="center">
            <Badge>Seeded</Badge>
            <Text>
              Space {data.config.confluenceSpaceKey} · Project {data.config.jiraProjectKey}
            </Text>
          </Inline>
        )}
      </Stack>

      <Stack space="space.200">
        <Heading as="h2">2. Newsroom settings</Heading>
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
            <Text>Daily scheduled cycle</Text>
            <Toggle
              isChecked={form.scheduleEnabled}
              onChange={(event) => setForm({ ...form, scheduleEnabled: event.target.checked })}
            />
          </Inline>
        </Inline>
        <LoadingButton
          isLoading={busy === "saveSettings"}
          onClick={async () => {
            const saved = await call("saveSettings", {
              topicsText: form.topicsText,
              excludeText: form.excludeText,
              styleGuidePageId: form.styleGuidePageId,
              jiraProjectKey: form.projectKey,
              confluenceSpaceKey: form.spaceKey,
              gateSelection: form.gateSelection ? "HUMAN" : "AUTO",
              gateQa: form.gateQa ? "HUMAN" : "AUTO",
              scheduleEnabled: form.scheduleEnabled,
            });
            if (saved) {
              setNotice(`Settings saved as version ${saved.version}.`);
              await refresh(true);
            }
          }}
        >
          Save settings
        </LoadingButton>
      </Stack>

      <Stack space="space.200">
        <Heading as="h2">3. Editorial desk</Heading>
        {!run ? (
          <Text>No runs yet. Seed the newsroom, then start a cycle.</Text>
        ) : (
          <Stack space="space.200">
            <Inline space="space.100" alignBlock="center">
              <Text>{run.issueKey}</Text>
              <Lozenge appearance={stageAppearance(run.stage)}>{run.stage}</Lozenge>
              <Text>Updated {run.updatedAt}</Text>
            </Inline>

            <Stack space="space.100">
              {run.candidates?.map((candidate) => {
                const score = run.triage?.scores?.find((item) => item.candidateId === candidate.id);
                return (
                  <Stack key={candidate.id} space="space.050">
                    <Inline space="space.100" alignBlock="center">
                      <Text>{candidate.title}</Text>
                      <Lozenge>{candidate.id}</Lozenge>
                      {score ? <Lozenge appearance="information">score {score.total}</Lozenge> : null}
                    </Inline>
                    <Text>{candidate.summary}</Text>
                    <Text>{candidate.sourceUrl}</Text>
                    {run.stage === "AWAITING_SELECTION" ? (
                      <Button
                        appearance="primary"
                        onClick={() => call("selectCandidate", { issueKey: run.issueKey, candidateId: candidate.id })}
                      >
                        Select this story
                      </Button>
                    ) : null}
                  </Stack>
                );
              })}
            </Stack>

            {lastQa ? (
              <Stack space="space.100">
                <Heading as="h3">QA verification matrix (attempt {lastQa.attempt})</Heading>
                <Inline space="space.100" alignBlock="center">
                  <Lozenge appearance={lastQa.verdict === "APPROVED" ? "success" : "removed"}>
                    {lastQa.verdict}
                  </Lozenge>
                  <Text>{lastQa.rows?.length || 0} claims checked</Text>
                </Inline>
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
                <Button
                  appearance="primary"
                  onClick={() => call("approveQa", { issueKey: run.issueKey, decision: "approve" })}
                >
                  Approve and send to Writer
                </Button>
                <Button
                  onClick={() => call("approveQa", { issueKey: run.issueKey, decision: "request-changes" })}
                >
                  Request more research
                </Button>
              </ButtonGroup>
            ) : null}

            {run.package ? (
              <Stack space="space.100">
                <Heading as="h3">Publication package</Heading>
                <Text>{run.package.headline}</Text>
                <Text>{run.package.metaDescription}</Text>
                <CodeBlock text={run.package.html} language="html" />
                <Button onClick={copyPackage}>Copy HTML for WordPress</Button>
              </Stack>
            ) : null}

            {run.briefPageId ? <Text>Research brief page: {run.briefPageId}</Text> : null}
            {run.finalPageId ? <Text>Publication draft page: {run.finalPageId}</Text> : null}
          </Stack>
        )}

        <LoadingButton
          appearance="primary"
          iconBefore="send"
          isLoading={busy === "startRun"}
          isDisabled={!form.projectKey}
          onClick={async () => {
            const started = await call("startRun", { projectKey: form.projectKey });
            if (started) setNotice(`Cycle started on ${started.issueKey}. This panel refreshes while it runs.`);
          }}
        >
          Run news cycle
        </LoadingButton>
      </Stack>

      <Stack space="space.200">
        <Heading as="h2">4. Editorial memory</Heading>
        <Text>Scout reads this before every search. Approved and rejected ideas both count.</Text>
        {memory.length === 0 ? (
          <Text>Nothing remembered yet.</Text>
        ) : (
          memory.slice(0, 10).map((entry, index) => (
            <Inline key={`${entry.title}-${index}`} space="space.100" alignBlock="center">
              <Lozenge appearance={entry.decision === "APPROVED" ? "success" : "removed"}>{entry.decision}</Lozenge>
              <Text>{entry.title}</Text>
              <Text>{entry.reason}</Text>
            </Inline>
          ))
        )}
      </Stack>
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
