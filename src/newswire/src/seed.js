import { kvs } from "@forge/kvs";
import { ensureSpace, upsertPage } from "./lib/confluence";
import { saveConfig } from "./lib/config";
import { createEditorialIssue, createProject, getProject } from "./lib/jira";
import { MEMORY_INDEX_KEY } from "./lib/constants";

const STYLE_GUIDE = `<h1>House Style Guide</h1>
<p><strong>Voice:</strong> Direct, curious, technically literate. Explain jargon the first time. Never hype.</p>
<h2>Structure</h2>
<ul>
<li>Lead with the concrete change, not with "in today's rapidly evolving landscape".</li>
<li>One idea per paragraph. Short paragraphs.</li>
<li>Every number gets a source link. Every quote gets an attribution.</li>
</ul>
<h2>Banned</h2>
<p>game-changer, revolutionary, unleash, delve, in today's fast-paced world, paradigm shift.</p>
<h2>Formatting</h2>
<ul>
<li>Headline: sentence case, no colon unless it earns it.</li>
<li>Use <code>inline code</code> for product and API names.</li>
<li>Close with "Why it matters", two sentences max.</li>
</ul>`;

const PAST_ARTICLES = [
  {
    title: "Past article: Forge async events cut long-running app timeouts",
    body: "Forge apps used to hit a hard ceiling on long-running work. The async events API changes that by handing work to a consumer function with a much longer runtime. The practical lesson: do the fast part in the UI resolver, and queue the slow part. Teams that adopt this pattern stop fighting timeouts and start designing for them.",
  },
  {
    title: "Past article: What an Atlassian app can and cannot see",
    body: "An app installed in Jira does not automatically get Confluence data, even on the same site. Product boundaries are explicit. Developers must declare compatibility and request the right scopes. The upside is a clear security model: the app sees only what it was granted, and the customer can revoke it.",
  },
  {
    title: "Past article: Human gates are a feature, not a compromise",
    body: "Autonomous pipelines are impressive in a demo and terrifying in production. The better pattern is a visible state machine with named gates: the machine does the tedious part, a human signs off where the cost of being wrong is high. The gate is what turns an experiment into something a team will actually use.",
  },
  {
    title: "Past article: Why editorial memory beats a bigger prompt",
    body: "A longer prompt can hold more instructions, but it cannot remember what your team rejected last month. Keeping a decision log and retrieving it at the start of each run is cheaper than fine-tuning and easier to audit. The newsroom gets better because its context gets better, not because the model changed.",
  },
];

export async function seedDemo({ projectKey, spaceKey, accountId, asApp = false, createDedicatedProject = false }) {
  if (!projectKey && !createDedicatedProject) throw new Error("Choose a Jira project before seeding.");
  const space = spaceKey || "NEWSWIRE";

  const spaceInfo = await ensureSpace({ key: space, name: "NewsWire Demo Newsroom", asApp });

  // Prefer a dedicated NewsWire project (simple default workflow) over a
  // borrowed demo project with a multi-stage custom workflow. Reuses the
  // project if a previous seed already created it.
  let projectKeyUsed = projectKey;
  if (createDedicatedProject && !asApp) {
    for (const candidateKey of ["NW", "NWIRE", "NEWSWIRE"]) {
      const existing = await getProject(candidateKey).catch(() => null);
      if (existing) {
        projectKeyUsed = candidateKey;
        break;
      }
      try {
        await createProject({ key: candidateKey, name: "NewsWire", leadAccountId: accountId });
        projectKeyUsed = candidateKey;
        break;
      } catch (error) {
        console.log(`createProject ${candidateKey} failed: ${String(error).slice(0, 200)}`);
      }
    }
  }

  const parent = await upsertPage({
    spaceId: spaceInfo.id,
    title: "NewsWire Newsroom",
    storage: `<h1>NewsWire Newsroom</h1>
<p>This space is the editorial memory for the NewsWire demo. The style guide, past articles and decision log live here.</p>`,
    asApp,
  });

  const style = await upsertPage({
    spaceId: spaceInfo.id,
    title: "House Style Guide",
    parentId: parent.id,
    storage: STYLE_GUIDE,
    asApp,
  });

  const articlePages = [];
  for (const article of PAST_ARTICLES) {
    const page = await upsertPage({
      spaceId: spaceInfo.id,
      title: article.title,
      parentId: parent.id,
      storage: `<h1>${article.title.replace(/^Past article: /, "")}</h1><p>${article.body}</p>`,
      asApp,
    });
    articlePages.push(page);
  }

  const memory = await upsertPage({
    spaceId: spaceInfo.id,
    title: "Editorial Memory",
    parentId: parent.id,
    storage: `<h1>Editorial Memory</h1>
<p>Every run appends its decision here: the story, the verdict, and the reason. Scout reads this before searching.</p>`,
    asApp,
  });

  const config = await saveConfig(
    {
      seeded: true,
      setupComplete: false,
      jiraProjectKey: projectKeyUsed,
      confluenceSpaceKey: space,
      confluenceSpaceId: spaceInfo.id,
      newsroomParentPageId: parent.id,
      styleGuidePageId: style.id,
      archiveParentPageId: parent.id,
      memoryPageId: memory.id,
    },
    accountId
  );

  await kvs.set(
    MEMORY_INDEX_KEY,
    PAST_ARTICLES.map((article) => ({
      date: "2026-11-01",
      title: article.title,
      decision: "APPROVED",
      reason: "Seeded past article.",
      issueKey: "",
      negativeKeywords: [],
    }))
  );

  const issueKey = await createEditorialIssue({
    projectKey: projectKeyUsed,
    summary: "NewsWire demo: run the editorial cycle",
    description:
      "Open the NewsWire console and press Run. This ticket receives the agent audit trail, QA matrix and publication package.",
    asApp,
  });

  return {
    config,
    issueKey,
    projectKey: projectKeyUsed,
    space,
    pages: { parent: parent.id, style: style.id, memory: memory.id, articles: articlePages.map((page) => page.id) },
  };
}

// Manifest function module entry point (the resolver calls seedDemo directly).
export const seed = seedDemo;
