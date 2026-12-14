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
