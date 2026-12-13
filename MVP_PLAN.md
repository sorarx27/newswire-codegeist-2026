# NewsWire V0.1 — MVP Implementation Plan

Codegeist 2026 · Deadline **Dec 22, 2026, 12:00 PM PT** · Plan written Dec 12, 2026.

## 1. Goal and demo promise

**NewsWire turns a Confluence style guide into a working editorial desk in Jira.**

A judge installs the app, seeds a demo newsroom, clicks **Run news cycle**, and watches:

1. Scout finds 3 real, current candidate stories for the configured niche.
2. QA (the editor-in-chief agent) scores them and picks one — or waits for the human editor.
3. Research builds a sourced brief in Confluence.
4. QA verifies the draft claim-by-claim and shows a verification matrix.
5. On a real failure, one automatic revision loop runs; a second failure escalates to the human.
6. Writer produces a CMS-ready article package and a Confluence draft; Jira holds the audit trail.

No staged failures. The QA verdict is computed from the draft and the fetched sources.

## 2. Scope

### Must (the V0.1 demo)

- Forge app installable on Jira (required) + Confluence (optional), single site.
- Settings page: topics/keywords, exclusions, style-guide page, archive space, gate toggles, Jira project key, Confluence space.
- Seed demo newsroom: style guide, 4 past articles, editorial memory page, sample Jira issue.
- Scout: live keyless discovery (RSS / Google News RSS) for the niche, dedupe against archive, 3 candidates with sources.
- QA triage: scorecard + pick, auto or human gate.
- Research: sourced brief with bibliography in Confluence.
- QA verify: claim matrix with PASS/FAIL/UNVERIFIED; one auto revision loop; human escalation on second failure.
- Writer: reads style guide + past articles, writes Confluence draft, produces a CMS-ready package (HTML, Markdown, meta description, tags).
- Copy-to-clipboard export for WordPress.
- Jira audit trail: every stage appends a comment; ticket labels track stage.
- Editorial memory: append a decision record per run; Scout reads a digest before searching.
- Offline demo mode: cached real results, clearly labeled with timestamp.

### Should (if the spine is done early)

- Trend/keyword momentum scoring folded into Scout.
- Live search API (Tavily/Brave/Serper) when a key is configured.
- Per-tenant schedule (hourly tick + due check).
- WordPress REST publish (site URL + application password).
- Memory dashboard: approved/rejected counts, top rejection reasons, source quality.
- `rovo:mcp` bonus module exposing NewsWire tools.

### Won't (V0.1)

- Five fully autonomous agents with agent-to-agent handoff.
- Autopilot from cron to published article with no human gates.
- A/B headline testing, social trend APIs, image generation.
- Full admin dashboard, Marketplace listing, other CMS integrations.
- Embeddings/vector memory and fine-tuning.

## 3. Agent architecture

```
Scout ── 3 candidates + sources ──▶ QA (triage skill)
                                    │
                         auto ──────┼──▶ pick #1
                         human ─────┼──▶ Jira scorecard, wait for editor
                                    ▼
                                 Research (brief + bibliography)
                                    │
                                    ▼
                                 QA (verify skill)
                              ┌─────┴─────┐
                          FAIL│           │PASS
                              ▼           ▼
                           Research     Writer → Confluence draft
                           (revise)        + CMS package
                              │
                     second FAIL → human review
```

- **QA is the hub**: one `rovo:agent` with two `rovo:skill`s (`triage-candidates`,
  `verify-draft`). It sees every candidate, brief, and draft.
- **Orchestration is a Forge function state machine**, not agent-to-agent
  handoff. Agents provide judgment; the orchestrator routes and persists.
- **Writes are done by the orchestrator**, so automation-invoked agents are
  never blocked by the `CREATE/UPDATE/DELETE/TRIGGER` restriction.

## 4. Forge architecture

### Compatibility

- **Jira required, Confluence optional** (all UI lives in Jira; Confluence is
  content storage and context). This is reversible only before first deploy.
- Single site. Declared under `app.compatibility`.

### Modules

| Module | Purpose |
|---|---|
| `jira:adminPage` | NewsWire settings + seed + memory dashboard |
| `jira:issuePanel` | Editorial desk: candidates, scorecard, matrix, package |
| `function` (resolver) | UI bridge, ≤25 s |
| `function` (orchestrator, `timeoutSeconds: 900`) | Pipeline stages via async events |
| `function` (seed) | Create Confluence pages + Jira issue |
| `consumer` (async events) | Enqueue/run the pipeline |
| `scheduledTrigger` | Optional per-tenant schedule (tick + due check) |
| `action` | `score-candidates` (GET), `record-verdict` (UPDATE) |
| `rovo:agent` | NewsWire Editor |
| `rovo:skill` | `triage-candidates`, `verify-draft` |
| `rovo:mcp` | Later/bonus only |

> `rovo:skill` and `rovo:mcp` are Preview. Add `app.rovo` metadata from the start
> even though it is only mandatory from Jan 5, 2027.

### Runtime

- Node.js 24.x, UI Kit (`@forge/react`), Forge KVS.
- Forge LLM API for stage prompts (no external model key for judges).
- External fetch: declare RSS/search domains under
  `permissions.external.fetch.backend`; configurable egress for arbitrary
  WordPress sites later.

## 5. State machine

Stored in KVS `run:{issueKey}` and mirrored as Jira labels (not custom statuses,
so a judge's stock workflow still works):

```
NEW → SCOUTING → TRIAGE
TRIAGE → [AWAITING_SELECTION] → RESEARCHING
RESEARCHING → VERIFYING
VERIFYING → [REVISION] → VERIFYING
VERIFYING → [AWAITING_QA_SIGNOFF] → DRAFTING
DRAFTING → READY_TO_PUBLISH → PUBLISHED
Any stage → FAILED / HUMAN_REVIEW
```

- Gate 1 (`storySelection`): HUMAN or AUTO.
- Gate 2 (`qaFactCheck`): HUMAN or AUTO.
- Auto revision loop: max 1. Second failure → `HUMAN_REVIEW` regardless of gate.

## 6. Data model (Forge KVS)

```json
// config:newsroom (versioned)
{
  "version": 7,
  "publicationName": "TechPulse Daily",
  "niche": "Enterprise AI & developer infrastructure",
  "topics": [{ "label": "AI agents", "keywords": ["AI agent"], "weight": 3 }],
  "excludeKeywords": ["crypto"],
  "freshnessHours": 72,
  "maxCandidates": 3,
  "sources": { "rss": ["https://example.com/feed"], "searchApi": "tavily" },
  "jiraProjectKey": "NW",
  "confluenceSpaceKey": "NEWS",
  "styleGuidePageId": "1048577",
  "archiveParentPageId": "1048580",
  "gates": { "storySelection": "HUMAN", "qaFactCheck": "AUTO" },
  "qa": { "strict": true, "maxAutoLoops": 1 },
  "schedule": { "enabled": false, "cron": "0 7 * * *" }
}

// run:{issueKey}
{
  "configVersion": 7,
  "stage": "VERIFYING",
  "candidates": [{ "id": "c1", "title": "...", "sourceUrl": "...", "publishedAt": "..." }],
  "selectedCandidateId": "c1",
  "brief": { "thesis": "...", "claims": [], "sources": [], "firstDraft": "..." },
  "qaHistory": [{ "attempt": 1, "skill": "verify-draft", "verdict": "DECLINED", "matrix": [] }],
  "autoLoops": 0,
  "finalPageId": null,
  "package": { "html": "...", "markdown": "...", "metaDescription": "...", "tags": [] }
}
```

## 7. QA design (real verification)

Two layers, in order:

1. **Deterministic** against the fetched bibliography:
   - every factual claim has a citation;
   - every number/date/name/quoted string appears in a fetched source snippet;
   - every cited URL was actually retrieved and stored;
   - style checks: word count, banned words from the style guide.
2. **LLM judgment** for semantic support: does this source actually back this claim?

Output is a claim matrix:

```json
{
  "claims": [
    { "id": "c1", "text": "...", "sourceUrl": "...", "quote": "...",
      "status": "PASS|FAIL|UNVERIFIED", "reason": "..." }
  ],
  "verdict": "APPROVED|DECLINED",
  "summary": "2 claims unsupported by the cited source."
}
```

QA rejects only with itemized rows. The revision loop addresses those rows.
**Strict mode** (default): any uncited claim blocks publication. The human gate
is the override.

## 8. Editorial memory

- Each run appends a record to the Confluence **Editorial Memory** page:
  candidate, source, decision, reason, QA verdict, final page.
- Scout reads a digest before searching: recent approved topics, rejected
  topics + reasons, auto-derived negative keywords, source stats.
- **Published archive** and **Editorial Memory** are separate trees. Dedup
  checks Published only; Scout learns from both.
- Honest framing: retrieval-based context, not model learning.

## 9. Configuration

- Full settings page in Jira admin; quick controls in the issue panel.
- Config is versioned (`updatedAt`, `updatedBy`) and snapshotted per run.
- Validation: non-empty keywords, dedupe, keyword cap, RSS URL check.
- One-off topic override for a single run.
- Topics can be weighted; exclusions are negative keywords.

## 10. UI surfaces

**Jira admin page (NewsWire Settings)**
- Publication profile, topics editor, sources, Confluence bindings, gates,
  schedule, seed button, memory stats.

**Jira issue panel (Editorial Desk)**
- Stage banner + Run/Pause/Resume.
- Candidate cards with scores (Approve / choose #2/#3 when human gate).
- Verification matrix with PASS/FAIL/UNVERIFIED badges.
- Article package preview with Copy HTML / Copy Markdown / Copy meta.
- Link to the Confluence brief/draft.

**Confluence (content, not UI)**
- Style Guide, Past Articles, Research Briefs, Drafts, Editorial Memory.

## 11. Seed and demo mode

`Seed demo newsroom` creates:
- Confluence space/folder with a style guide, 4 past articles, memory page.
- A sample Jira issue in the configured project.
- Config defaults for an "AI & developer tools" publication.

**Offline demo mode**: cached real search results + source snippets, labeled
`Cached <timestamp>`. Live mode is the default; the toggle exists only for a
flaky network. Never present cached data as live.

## 12. Milestones (assumes ~6–8 focused hours/day)

| Day | Date | Deliverable |
|---|---|---|
| 0 | Dec 12 | Plan, scaffold `rovo-agent-skill` preset, hello-world deployed + installed |
| 1 | Dec 13 | Manifest (Jira + Confluence), settings page, seed data |
| 2 | Dec 14 | Orchestrator + state machine + Scout (RSS) → candidates in Jira |
| 3 | Dec 15 | QA triage scorecard + human selection gate |
| 4 | Dec 16 | Research brief + bibliography in Confluence |
| 5 | Dec 17 | QA verification matrix + one auto revision loop |
| 6 | Dec 18 | Writer: Confluence draft + CMS package + copy export |
| 7 | Dec 19 | Memory digest + polish + clean-environment install test |
| 8 | Dec 20 | Demo video draft + fix list |
| 9 | Dec 21 | Freeze, final video, Devpost submission |
| 10 | Dec 22 | Buffer only; submit before 12:00 PM PT |

**Critical path if time slips:** Scout → QA triage → Research → QA verify →
Writer, with the human gate and memory as the first cuts. The QA matrix is the
last thing to cut.

## 13. Acceptance criteria (V0.1 is done when)

- A fresh user can install from the link and connect Confluence.
- Seed creates usable demo content in under a minute.
- Run produces 3 real candidates with working source links.
- Human gate pauses and resumes correctly.
- QA produces a matrix; a genuine failure triggers a revision; a second failure escalates.
- Writer creates a Confluence page and a copyable CMS package.
- Every stage is visible in Jira comments.
- Offline demo mode works with no network.
- Demo video is under 5 minutes.

## 14. Risks and fallbacks

| Risk | Fallback |
|---|---|
| Rovo `rovo:skill` Preview instability | Run stages as Forge LLM prompts; keep the QA agent as the chat surface |
| Multi-product install friction | Test early; worst case ship Jira-only and use Confluence REST as optional |
| RSS/search blocked by egress | Declare domains; add a second source; cached mode as last resort |
| Forge LLM unavailable on the site | External model key (adds egress + judge friction) |
| Pipeline exceeds function time | Async events with `timeoutSeconds: 900`; chunk stages into separate invocations |
| Time | Cut memory, schedule, WordPress API, trend scoring — keep the QA loop |

## 15. Open decisions (defaults in brackets)

- Track: **Business teams** [default] or Specialized industries.
- Required product: **Jira required + Confluence optional** [default].
- QA mode: **strict** [default] or advisory.
- Search API key: none yet → keyless RSS [default].
- WordPress test site: none yet → copy-paste export only [default].
- Team/time: unknown; milestones assume solo at ~6–8 h/day.
