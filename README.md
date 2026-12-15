<p align="center">
  <img src="pitch/logo/newswire-logo-512.png" alt="NewsWire" width="420">
</p>

# NewsWire — the editorial desk that remembers

An autonomous multi-agent newsroom for Atlassian, built on **Forge** for
**Codegeist 2026** (“Build with context. Ship with confidence.”).

NewsWire turns your Confluence house style guide and article archive into a
working editorial pipeline in Jira: live news discovery → QA triage →
sourced research → claim-by-claim verification → a house-voice article
package — with every decision logged to editorial memory so the desk gets
sharper every cycle.

## Demo

▶ **Demo video:** _(add YouTube link after upload)_

## Install (judges)

1. Open the installation link from the Devpost submission (site admin required),
   **or** install from source (below).
2. In Jira, open **Apps → NewsWire** and follow the two-step wizard:
   connect a project + Confluence space (or let seed create a dedicated
   NewsWire project), then pick a niche preset or write your own.
3. Click **Seed demo newsroom**, adjust topics if you like, then
   **Run news cycle**.

No external API keys required. Models run on Forge LLMs; discovery uses
Google News RSS + your configured RSS feeds (fetched via reader proxy);
article text is fetched through Jina Reader.

## Install from source

Requires Node.js 22.x/24.x LTS, git, and the Forge CLI.

```sh
npm install -g @forge/cli
forge login
forge site provision        # free 90-day dev site (one per account)
cd src/newswire
npm install
forge deploy -e production
forge install -s <your-site>.atlassian.net -p jira -e production
forge install -s <your-site>.atlassian.net -p confluence -e production
```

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
                       (1 auto loop)   + copy-ready article package
                              │
                     2nd FAIL → human editor
```

Highlights:

- **QA is the hub** — one Rovo agent (`rovo:agent`) with two `rovo:skill`
  playbooks (triage + verify). Verification is two-layered: deterministic
  citation/quote/number checks against *fetched* sources, then LLM semantic
  review, producing a claim matrix. Nothing is staged — verdicts are computed.
- **Editorial memory** — approvals, rejections, saves, and discards are
  logged; Scout reads the digest before every search.
- **Human gates** — story selection and QA sign-off are independently
  toggleable (human vs. autonomous); one automatic revision loop, then a human.
- **Saved for later** — park a candidate as a labelled To Do ticket, then
  re-run it any time (skips Scout/Triage, enters at Research).
- **Assign at publish** — the cycle ticket is assigned to your chosen editor
  exactly when it reaches Ready to Publish; completing it in Jira (or via
  “Mark complete”) flips the draft to Complete everywhere.
- **Dashboard** — pipeline funnel and QA pass-rate from live run data.

## Tech stack

| Layer | Choice |
|---|---|
| Platform | Atlassian Forge (multi-product: Jira required, Confluence optional) |
| Frontend | UI Kit (`@forge/react`), tabbed hub + setup wizard |
| Backend | Forge functions, async-events orchestrator (900s), scheduled trigger |
| AI | Forge LLMs (Atlassian-hosted Claude) + Rovo agent/skills/actions + `rovo:mcp` tools |
| Storage | Forge KVS (config, run state, editorial memory) |
| Discovery | Google News RSS (per-topic) + user RSS feeds via Jina Reader |

## Repository layout

```
src/newswire/   The Forge app (manifest, pipeline, UI, skills, prompts)
pitch/          Demo video project (Remotion), logo assets, demo script
                 — rendered MP4s are git-ignored; see pitch/video/
NOTES.md        Build log, decisions, verified platform facts
MVP_PLAN.md     Original V0.1 spec and scope
BRIEF.md        Hackathon facts (tracks, prizes, judging)
```

## License

MIT — see [LICENSE](LICENSE).
