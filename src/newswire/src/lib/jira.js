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

export async function createEditorialIssue({ projectKey, summary, description, asApp = false, labels = ["newswire-run"] }) {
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

// Saved-for-later stories live as labelled To Do tickets in the editorial project.
// Jira Cloud retired GET /rest/api/2/search and /rest/api/3/search (410);
// the supported endpoint is POST /rest/api/3/search/jql.
export async function searchSavedStories(projectKey) {
  if (!projectKey) return [];
  const jql = `project = ${projectKey} AND labels = "newswire-saved-for-later" ORDER BY created DESC`;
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
