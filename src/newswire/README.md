# NewsWire — an editorial desk that remembers

NewsWire is a Forge app for newsrooms and corporate content teams. It turns a
Confluence house style guide and archive into a working editorial pipeline in
Jira: discovery, triage, sourced research, claim-by-claim QA, and a CMS-ready
article package.

Built for **Codegeist 2026** ("Build with context. Ship with confidence.").

## How it works

```
Scout ── 3 candidates + sources ──▶ QA Editor (triage skill)
                                    │
                         HUMAN gate ┼──▶ Jira scorecard, editor picks
                         AUTO gate  ┼──▶ picks #1
                                    ▼
                                 Research (brief + bibliography in Confluence)
                                    │
                                    ▼
                                 QA Editor (verify skill)
                              ┌─────┴─────┐
                          FAIL│           │PASS
                              ▼           ▼
                       Research      Writer → Confluence draft
                       (1 auto loop)   + WordPress-ready package
                              │
                     2nd FAIL → human editor
```

- **Scout** searches live news for the configured niche (Google News RSS),
  dedupes against the published archive, and reads an editorial-memory digest
  (past approvals/rejections) before searching.
- **QA Editor** is one Rovo agent (`rovo:agent`) with two `rovo:skill`
  playbooks: `triage-candidates` and `verify-draft`. It scores candidates and
  later verifies every claim against fetched sources.
- **Research** builds a sourced brief in Confluence. Claims carry exact quotes.
- **QA verification is two-layered**: deterministic checks (citation present,
  quote found in the fetched source, numbers present) plus LLM semantic review.
  Output is a claim matrix of PASS / FAIL / UNVERIFIED rows.
- **Writer** reads the style guide and past articles, then produces a
  publication package: headline + variants, deck, body (HTML + Markdown),
  meta description, tags. Copy the HTML straight into WordPress.
- Orchestration is a Forge async state machine. Agents judge; the orchestrator
  routes and persists. Every stage lands in Jira comments and labels.

Nothing is staged: QA verdicts are computed from the draft and the fetched
sources. A genuine failure triggers one automatic revision, then a human.

## Install (judges)

1. Open the installation link from the Devpost submission (site admin required),
   or install from source:
   - Provision a free Atlassian dev site: `forge site provision`
   - `forge deploy -e production`
   - `forge install -s <your-site>.atlassian.net -p jira -e production`
   - `forge install -s <your-site>.atlassian.net -p confluence -e production`
2. In Jira, open **Apps → NewsWire**.
3. Pick a Jira project and a Confluence space, then click
   **Seed demo newsroom**. This creates the style guide, four past articles,
   the editorial-memory page, and a demo ticket.
4. Adjust topics if you like (defaults: AI agents, cloud tooling), then click
   **Run news cycle**.
5. Choose a story when the human gate pauses, watch the QA matrix, and copy
   the HTML package into WordPress.

No external API keys are required. Models run on Forge LLMs; discovery uses
Google News RSS; article text is fetched through Jina Reader.

## Configuration

Settings live in Forge KVS per installation and are versioned; each run
snapshots the config it used.

- Topics/keywords (weighted), exclusions, freshness window
- Jira project, Confluence space, style-guide page
- Gates: human vs. autonomous story selection and QA sign-off
- Daily scheduled cycle (hourly tick, runs when due)

## Platform surface

| Surface | Use |
|---|---|
| Jira | Editorial tickets, labels, audit comments, console UI |
| Confluence | Style guide, archive, briefs, drafts, editorial memory |
| Forge LLM | Scout, triage, research, verify, writer prompts |
| Rovo agent + skills | NewsWire Editor with triage/verify playbooks |
| Rovo MCP | `score-candidates` and `record-verdict` tools for custom agents |
| Async events | Long-running pipeline (900 s budget) |
| Scheduled trigger | Optional daily cycle |
| KVS | Config, run state, editorial memory |

## Develop

Requires Node.js 22.x/24.x LTS, git, and the Forge CLI 16.x.

```sh
npm install
forge lint
forge deploy -e development
forge install -s <your-site>.atlassian.net -p jira -e development
forge install -s <your-site>.atlassian.net -p confluence -e development
forge tunnel   # hot reload against your dev site
```

## Known limitations (V0.1)

- Candidate source URLs come from Google News RSS redirect links; they resolve
  to the publisher article when clicked.
- Only the primary fetched source is placed in the bibliography.
- WordPress output is copy-paste HTML/Markdown (direct REST publish is on the
  roadmap).
- "Learning" is retrieval-based editorial memory, not model training.
