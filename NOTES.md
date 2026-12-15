# NewsWire — Codegeist 2026 Notes

Running log, decisions, and verified platform facts. Newest at the top of the log.

## Decisions

- **Name:** NewsWire (chosen Dec 12, 2026).
- **Approach:** tight V0.1 first; PDD features get added only if the spine works.
- **Stack:** Atlassian Forge, Jira + Confluence, UI Kit, Forge KVS.
- **Track:** Business teams (tentative).
- **Bonus target:** Best Rovo Agent (primary); `rovo:mcp` module also shipped
  (score-candidates + record-verdict tools) — claim only one bonus on Devpost.
- **Required product:** Jira required + Confluence optional (implemented).
- **Track:** Business teams (chosen for submission; verify eligibility wording
  on Devpost before submitting).

## Verified platform facts (official docs, Dec 12, 2026)

### Rovo modules

| Module | Status | Key facts |
|---|---|---|
| `rovo:agent` | **GA** | Fields: `key`, `name` (≤30 chars), `description`, `icon`, `prompt` (string or resource path), `conversationStarters`, `actions[]`, `skills[]`, `followUpPrompt`. Surfaces: Rovo chat sidebar, Confluence/Jira AI toolbar, Automation rules (async), Forge bridge. Agents are **user- or automation-invoked**; there is no agent-to-agent handoff primitive. App agents only see data in the workspace where the app is installed. |
| `rovo:skill` | **Preview** | A directory with `SKILL.md` (YAML frontmatter: `name` 1–55 chars matching dir name, `description` 1–1024, optional `compatibility`, `metadata`, `license`, `allowed-tools`), optional `references/`. `dependencies.tools` lists `action` module keys from the same app. No executable scripts, no skill-to-skill deps, 100 MB dir limit. From **Jan 5, 2027**, apps defining `rovo:skill` must also define `app.rovo` metadata. |
| `rovo:mcp` | **Preview** | Fields: `key`, `name` (≤30 chars), `tools[]` (action keys, ≤50). **At most one module per app.** External MCP exposure is off by default; an admin enables it per installation. Endpoint: `https://mcp.atlassian.com/forge/<appId>`. From Jan 5, 2027 also requires `app.rovo` metadata. |
| `action` | GA | Fields: `key`, `name`, `function` (or `endpoint`), `actionVerb` (`GET`/`CREATE`/`UPDATE`/`DELETE`/`TRIGGER`), `description`, `inputs`. 5 MB data limit. Agents triggered by automation rules **cannot** invoke `CREATE`, `UPDATE`, `DELETE`, or `TRIGGER` actions. |

### Invocation and runtime limits

- UI-invoked function: **25 s** max.
- Web trigger, `action`, `rovo:agentConnector`: **55 s** max.
- Async events / scheduled-trigger functions: **900 s** max (default 55 s; extend with `timeoutSeconds`).
- Payload: 5 MB invocation, 500 KB front-end request, 5 MB front-end response.
- Memory: 512 MB default, 1024 MB max via `runtime.memoryMB`.
- Egress: 100 requests/runtime minute (external), 50,000/min per app.

### External fetch and egress

- External domains must be declared in `manifest.yml` under
  `permissions.external.fetch.backend`, or the invocation fails.
- `forge lint --fix` can add missing entries.
- Egress capabilities can make the app ineligible for *Runs on Atlassian*.

### Forge LLM API

- 100 requests/minute, 500,000 tokens/minute per installation.
- Inference timeout up to 5 minutes when using async events.
- Context windows by model tier: Haiku 200K/64K, Sonnet 1M/128K, Opus 1M/128K.

### Multi-product compatibility

- Only **Jira + Confluence** are supported together.
- One product is **required**, the other **optional**; both in a single site.
- Declared under `app.compatibility`.
- Multi-app compatible apps can only be listed on Marketplace as **paid** apps
  (free listings not supported) — irrelevant to a hackathon install link, but
  worth knowing.
- Global Apps (no required product) is an EAP.

## Architectural implications

1. The PDD's "agents hand off to each other" is not a Forge primitive. The
   pipeline must be orchestrated by Forge functions (or Automation rules), with
   Rovo agents as user-facing chat surfaces. For V0.1, one orchestrator function
   with stage prompts + Jira comments is the low-risk shape.
2. A multi-step editorial pipeline must run in **async events / scheduled
   trigger** functions (900 s), not a 25 s UI resolver.
3. External news search needs declared egress domains, an API key, and a
   **cached demo mode** so judges can run it without our keys.
4. Pick one required product for the multi-product app (Confluence is the
   natural required product; Jira optional) and verify install behavior early.
5. Avoid Jira custom workflow statuses in V0.1; use labels/comments or a
   dedicated project so a judge's stock project doesn't break the state machine.

## Toolchain (this machine)

- Node.js **24.22.3** (Forge-supported; Node 26 was removed)
- npm 11.19.1
- git 2.56.1
- Forge CLI **16.1.0**
- Forge skills installed in `.agents/skills/` (7 skills)

> Note: `node`, `forge`, and `git` are not on this shell's inherited PATH.
> Prepend `C:\Program Files\nodejs`, `%APPDATA%\npm`, and
> `C:\Program Files\Git\cmd` in commands, or restart the session.

## Open questions / blockers

- **Atlassian account + developer site + `forge login`** are required before
  deploy/install. The user must run `forge login` in their own terminal; never
  paste tokens into chat.
- Which product should be required for the multi-product manifest?
- Is the Forge LLM API enabled on our site, and which model tiers are available?
- Which external search API (Tavily / Brave / Serper) and how do we ship a keyless
  demo mode?
- Does `forge create --preset rovo-agent-skill` work before login?
- What is the judge install/distribution path for the submission?

## Build status (Dec 13, 2026)

- App scaffolded from `rovo-agent-skill` preset in `src/newswire/`; Developer
  Space "NewsWire" (`c551bac1-a927-4bc5-96f0-35e0b56bc5d9`); app id
  `ari:cloud:ecosystem::app/2089449d-36c1-476d-8748-59863447c82e`.
- Deployed to **development** (v5.9.0) and **production** (v2.0.0); installed
  (development) on https://one-atlas-ouus.atlassian.net in Jira + Confluence.
- End-to-end verified live (MC-66): seed → Scout (Google News RSS) → QA triage
  scorecard → human selection → research brief in Confluence → QA matrix
  APPROVED → writer draft + CMS package → `READY_TO_PUBLISH`; editorial memory
  appended. Earlier failed runs (MC-64 JSON parse, MC-65 stranded by an
  asUser-comment bug) were fixed; audit trail kept them honest.
- Logo processed to transparent PNGs (`pitch/logo/`); NW mark used as agent
  icon (`src/newswire/static/`).
- Dev web-trigger harness removed before production deploy; lint clean.
- **Sharing enabled** (Sharing with anyone; installation link lives in the
  Developer Console → Distribution page — do not commit the signed URL).
  Production at v3.9.0. Dev site bandwidth ~90% used (Dec 15) — wrap up live
  testing there; fresh installs get a clean allowance.
- **Pending user action:** record the demo video (<5 min, current tabbed UI)
  and submit on Devpost before Dec 22, 2026, 12:00 PM PT, with the console
  installation link pasted in.
- Known limitations: Google News redirect source URLs; single fetched source
  in bibliography; WordPress = copy-paste package only.

## Log

- **2026-12-13** — Built and verified NewsWire V0.1 end-to-end on the dev site;
  shipped scheduler + `rovo:mcp` bonus module; removed dev harness; deployed
  production v2.0.0. Next: enable console sharing, record demo, submit.
- **2026-12-12** — MVP implementation plan finalized in `MVP_PLAN.md`: agent
  architecture (Scout → QA hub → Research → Writer), Forge modules, state
  machine, QA matrix, memory design, milestones and acceptance criteria.
- **2026-12-12** — Researched Codegeist 2026; reviewed the PDD; chose NewsWire;
  installed Node 24 / git / Forge CLI / Forge skills; verified Rovo module,
  invocation, egress, LLM and multi-product facts. Next: scaffold the Forge app
  and get a hello-world deployed once login is available.
