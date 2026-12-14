import api, { route } from "@forge/api";

// Resolver calls run as the user; async pipeline calls run as the app.
function client(asApp) {
  return asApp ? api.asApp() : api.asUser();
}

export async function listProjects() {
  const response = await api.asUser().requestJira(route`/rest/api/2/project`);
  if (!response.ok) throw new Error(`Could not list Jira projects: ${response.status} ${await response.text()}`);
  const projects = await response.json();
  return projects.map((project) => ({ key: project.key, name: project.name }));
}

async function pickIssueType(projectKey, asApp) {
  try {
    const response = await client(asApp).requestJira(route`/rest/api/2/project/${projectKey}`);
    if (!response.ok) return "Task";
    const project = await response.json();
    const types = (project.issueTypes || []).filter((type) => !type.subtask);
    return (types.find((type) => type.name === "Task") || types[0] || { name: "Task" }).name;
  } catch {
    return "Task";
  }
}

export async function createEditorialIssue({ projectKey, summary, description, asApp = false, labels = ["newswire-run"], assigneeAccountId = "" }) {
  const issueType = await pickIssueType(projectKey, asApp);
  const response = await client(asApp).requestJira(route`/rest/api/2/issue`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      fields: {
        project: { key: projectKey },
        summary,
        description,
        issuetype: { name: issueType },
        labels,
        ...(assigneeAccountId ? { assignee: { accountId: assigneeAccountId } } : {}),
      },
    }),
  });
  if (!response.ok) throw new Error(`Could not create Jira issue: ${response.status} ${await response.text()}`);
  const issue = await response.json();
  return issue.key;
}

export async function addComment(issueKey, body, { asApp = false } = {}) {
  const response = await client(asApp).requestJira(route`/rest/api/2/issue/${issueKey}/comment`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ body }),
  });
  if (!response.ok) throw new Error(`Could not comment on ${issueKey}: ${response.status}`);
  return response.json();
}

export async function getProject(projectKey, { asApp = false } = {}) {
  const response = await client(asApp).requestJira(route`/rest/api/3/project/${projectKey}`);
  if (!response.ok) return null;
  return response.json();
}

// Creates a dedicated project with Jira's simple default workflow
// (To Do → In Progress → Done) instead of borrowing a seeded demo project
// whose custom workflow forces five transitions to publish.
export async function createProject({ key, name, leadAccountId, asApp = false }) {
  const response = await client(asApp).requestJira(route`/rest/api/3/project`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      key,
      name,
      projectTypeKey: "software",
      leadAccountId,
      description: "NewsWire editorial desk — story tickets, drafts, and saved topics.",
    }),
  });
  if (!response.ok) throw new Error(`Could not create project ${key}: ${response.status} ${await response.text()}`);
  return response.json();
}

export async function assignIssue(issueKey, accountId, { asApp = true } = {}) {
  const response = await client(asApp).requestJira(route`/rest/api/2/issue/${issueKey}`, {
    method: "PUT",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { assignee: { accountId } } }),
  });
  return response.ok;
}

// Saved-for-later stories live as labelled To Do tickets in the editorial project.
// Jira Cloud retired GET /rest/api/2/search and /rest/api/3/search (410);
// the supported endpoint is POST /rest/api/3/search/jql.
export async function searchSavedStories(projectKey) {
  if (!projectKey) return [];
  const jql = `project = ${projectKey} AND labels = "newswire-saved-for-later" AND statusCategory != Done ORDER BY created DESC`;
  const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      jql,
      fields: ["summary", "status", "created", "labels"],
      maxResults: 50,
    }),
  });
  if (!response.ok) {
    console.log(`searchSavedStories failed: ${response.status} ${(await response.text()).slice(0, 300)}`);
    return [];
  }
  const data = await response.json();
  return (data.issues || []).map((issue) => ({
    key: issue.key,
    summary: issue.fields?.summary || "",
    status: issue.fields?.status?.name || "",
    created: issue.fields?.created || "",
    labels: issue.fields?.labels || [],
  }));
}

// Reads a saved-for-later ticket back as plain text (Cloud returns ADF).
function adfToText(node) {
  if (!node) return "";
  if (typeof node === "string") return node;
  let out = node.text || "";
  for (const child of node.content || []) out += adfToText(child);
  if (node.type === "paragraph" || node.type === "heading") out += "\n\n";
  return out;
}

export async function getIssueText(issueKey) {
  const response = await api.asUser().requestJira(
    route`/rest/api/2/issue/${issueKey}?fields=summary,description,status,labels,created`
  );
  if (!response.ok) throw new Error(`Could not read ${issueKey}: ${response.status}`);
  const data = await response.json();
  return {
    key: data.key,
    summary: data.fields?.summary || "",
    status: data.fields?.status?.name || "",
    created: data.fields?.created || "",
    labels: data.fields?.labels || [],
    text: adfToText(data.fields?.description).trim(),
  };
}

// Live workflow status for a batch of issues, keyed by issue key.
export async function getIssueStatuses(keys) {
  const wanted = (keys || []).filter(Boolean);
  if (!wanted.length) return {};
  const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      jql: `key in (${wanted.join(",")})`,
      fields: ["status"],
      maxResults: 50,
    }),
  });
  if (!response.ok) return {};
  const data = await response.json();
  const byKey = {};
  for (const issue of data.issues || []) {
    byKey[issue.key] = {
      name: issue.fields?.status?.name || "",
      category: issue.fields?.status?.statusCategory?.key || "",
    };
  }
  return byKey;
}

// Moves an issue into the target status category ("In Progress", "Done", ...),
// hopping along the workflow when no direct transition exists (custom
// workflows like To Do → Planning → Accepted → … → Complete). Best-effort:
// returns false instead of throwing so bookkeeping never breaks the pipeline.
export async function transitionIssue(issueKey, targetCategory, { asApp = true } = {}) {
  const jira = client(asApp);
  const targetKey = targetCategory === "Done" ? "done" : targetCategory === "In Progress" ? "indeterminate" : null;

  const postTransition = async (id, fields) => {
    const response = await jira.requestJira(route`/rest/api/2/issue/${issueKey}/transitions`, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(fields ? { transition: { id }, fields } : { transition: { id } }),
    });
    return response.ok;
  };

  try {
    for (let hop = 0; hop < 6; hop += 1) {
      const list = await jira.requestJira(route`/rest/api/2/issue/${issueKey}/transitions`);
      if (!list.ok) return false;
      const data = await list.json();
      const transitions = data.transitions || [];
      if (!transitions.length) return false;

      const landsInTarget = (t) =>
        t.to?.statusCategory?.name === targetCategory ||
        (targetKey && t.to?.statusCategory?.key === targetKey) ||
        t.to?.name === targetCategory;

      const direct = transitions.find(landsInTarget);
      if (direct) {
        if (await postTransition(direct.id, null)) return true;
        if (targetCategory === "Done") {
          // Many workflows require a resolution on the Done transition.
          return postTransition(direct.id, { resolution: { name: "Done" } });
        }
        return false;
      }

      // No direct route: take a forward transition and retry. Prefer
      // publish/accept/submit-style moves and avoid reject/back/revisit loops
      // that custom workflows (e.g. MC) include at review stages.
      const backwards = /reject|revisit|back|reopen|decline/i;
      const forwardRank = (t) => {
        const name = `${t.name || ""} ${t.to?.name || ""}`.toLowerCase();
        if (/complete|publish|done/.test(name)) return 0;
        if (/accept|approve/.test(name)) return 1;
        if (/submit|review/.test(name)) return 2;
        if (/start|plan/.test(name)) return 3;
        return 4;
      };
      const candidates = transitions.filter((t) => !backwards.test(t.name || ""));
      const pool = (candidates.length ? candidates : transitions).slice().sort((a, b) => forwardRank(a) - forwardRank(b));
      const step = pool[0] || transitions[0];
      if (!(await postTransition(step.id, null))) return false;
    }
    return false;
  } catch (error) {
    console.log(`transitionIssue ${issueKey} -> ${targetCategory} failed: ${String(error).slice(0, 200)}`);
    return false;
  }
}

// Uses labels instead of custom workflow statuses so the app works in any Jira project.
export async function setStageLabel(issueKey, stage, { asApp = false } = {}) {
  const jira = client(asApp);
  const read = await jira.requestJira(route`/rest/api/2/issue/${issueKey}?fields=labels`);
  if (!read.ok) return;
  const data = await read.json();
  const labels = (data.fields?.labels || []).filter(
    (label) => !label.startsWith("newswire-") && label !== "newswire-run"
  );
  labels.push("newswire-run", `newswire-${String(stage).toLowerCase().replace(/_/g, "-")}`);

  await jira.requestJira(route`/rest/api/2/issue/${issueKey}`, {
    method: "PUT",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ fields: { labels } }),
  });
}
