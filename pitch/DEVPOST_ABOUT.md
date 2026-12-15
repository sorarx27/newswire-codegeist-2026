# NewsWire — the editorial desk that remembers

## Inspiration

A while back I built a news site that used a single AI agent to write articles. It worked, technically. The articles were readable, the publishing was automatic — and every morning it wrote like a stranger. It didn't know our house style, it re-pitched stories we'd already covered two days earlier, and it published numbers it couldn't back up. The writing wasn't the hard part. The forgetting was.

When I read this year's Codegeist theme — "Build with context. Ship with confidence." — that experiment came straight back to me. Context isn't a bigger prompt. For a newsroom, context is the style guide in the wiki, the archive of what you've already published, and the list of ideas you rejected last month and why. So I built NewsWire: not a smarter writer, but a desk that remembers.

## What it does

NewsWire lives inside Jira and Confluence and runs a full editorial cycle:

1. **Scout** searches live news topic by topic — Google News plus any RSS feeds you configure (no API keys anywhere) — and reads the editorial memory of past decisions before it pitches anything.
2. **QA Editor (triage)** scores the three strongest candidates and recommends one. You pick the story in the console — or save candidates for later, or discard the slate. Every choice is logged.
3. **Research** builds a sourced brief in Confluence, fetching the story plus corroborating coverage from other outlets when Scout found it.
4. **QA verification** checks every factual claim in the draft against the fetched sources — deterministic checks first (citation present? quote actually in the source? numbers present?), then a semantic review. The result is a claim matrix: PASS, FAIL, or UNVERIFIED, with a reason for each row. A declined draft gets one automatic revision, then it escalates to a human.
5. **Writer** drafts in your house voice — read fresh from your Confluence style guide and recent articles every cycle — and produces a copy-ready package: HTML, plain text, or Markdown for whatever CMS you publish to. The ticket is assigned to an editor only at this point, when there's actually something to publish. Marking it complete in Jira (or in NewsWire) closes the loop everywhere.

Nothing runs until you press **Run news cycle**, and nothing publishes without passing verification. The whole cycle leaves an audit trail in Jira comments and Confluence pages — you can always see *why* the desk did what it did.

Setup is a two-step wizard: connect a project and a space, pick a niche (presets for technology, health, finance, or general news — or write your own), set topics, keywords, gates, and schedule. After that, the desk opens straight onto the Dashboard: pipeline funnel, QA pass quality, latest drafts, and saved stories.

## How I built it

NewsWire is a multi-product Forge app — Jira required, Confluence optional, one site. The console is UI Kit: a setup wizard, then a tabbed workspace (Dashboard, News Cycle, Drafts, Saved For Later, Editorial Summary).

The pipeline itself is deliberately *not* five autonomous agents handing off to each other, because Forge doesn't do that — and pretending otherwise would be dishonest. Instead, an async Forge function orchestrates five stages (each with its own prompt and role), because UI functions die at 25 seconds and a news cycle needs minutes. The NewsWire Editor is also a real Rovo agent with triage and verify skills for chat, but the cycle itself is orchestrated code calling Atlassian-hosted Forge LLMs. No API keys for judges to bring, nothing to configure beyond the wizard.

State lives in Forge KVS: versioned config, per-run snapshots (so editing settings mid-cycle never changes a run in flight), and the editorial memory log. Jira tickets carry labels rather than custom workflow statuses, so the app works in a stock project on a fresh install. That turned out to matter more than I expected.

## Challenges I ran into

- **Fresh installs are liars' detectors.** My dev site had every space and project pre-created, so seeding "worked" for days — until a clean account hit a Confluence v2 space-creation payload I'd written in the old v1 shape. It failed instantly, publicly, on step one of setup. Fixed, and now I test creation paths against virgin keys.
- **Real Jira workflows are not To Do → Done.** The demo project I started in had six statuses, and moving a ticket from To Do to Complete means hopping Planning → Ready for review → In Review → Accepted. NewsWire's transitions now walk the workflow forward (and deliberately skip the "Reject" paths), because an assignee clicking through five stages to publish one article is a non-starter.
- **Scout starved itself.** My deduplication vetoed anything resembling any past decision, and after a few cycles there was almost nothing left to pitch. Now dedupe only blocks re-publishing actual published stories, and a deterministic top-up from the raw feed guarantees a full slate of three.
- **UI Kit has opinions.** No custom CSS, no embedding my logo image, and a Select component that wants option objects, not strings. The navy header survived by making the banner background mode-aware instead — in dark mode it flips pale so the inverse text stays readable. I learned that one from a screenshot of my own bug.

## Accomplishments I'm proud of

- The QA loop caught a real failure in my own testing: three claims in a draft traced back to a source whose text was just the claims restated back at us. The matrix marked them UNVERIFIED with reasons, the draft was declined and revised — no staging, no fake scenario. That's the moment I knew the verification core actually worked.
- Saved-for-later topics restart a cycle *at Research*, skipping Scout and Triage, because an editor already chose that story. The backlog ticket moves through its lifecycle as the cycle runs and closes when the draft publishes.
- The whole thing runs end-to-end on a fresh site from the installation link: wizard → seed → run → select → verify → publish-ready, assigned to the editor you picked, with the Dashboard showing the funnel and verification quality accumulating per cycle.

## What I learned

- "The agents learned" is usually a lie we tell by accident. NewsWire doesn't learn weights; it retrieves memory. The honest version — *Scout reads the decision log before it searches* — turned out to be the better product story anyway, because you can audit it.
- Verification needs structure before it needs a model. Forcing Research to emit claims with exact quotes and source URLs made QA mostly deterministic and explainable, with the LLM only judging the genuinely semantic residue.
- Assignment timing is a product decision, not an implementation detail. Assigning a ticket at creation made it show up in someone's "Assigned to me" with nothing to do yet. Assigning at Ready to Publish fixed the workflow in one line of reasoning.

## What's next

- Direct WordPress publishing (REST + application passwords, customer-managed egress) alongside the copy-ready package.
- GDELT as a second keyless discovery source for wider international coverage.
- Per-source quality tracking in editorial memory, so Scout prefers outlets that keep surviving QA.

## Try it out

Installation link: **[paste your Developer Console distribution link here]**

1. Open the link while signed in as a site admin and install into Jira (connect Confluence when prompted).
2. Go to **Apps → NewsWire** and follow the wizard — or just click **Seed demo newsroom** for a ready-made desk.
3. Press **Run news cycle**, pick a story, and watch it go through research, verification, and writing.
4. Open the resulting draft from the **Drafts** tab and copy it as HTML, text, or Markdown.

Runs best on a free Atlassian Cloud dev site — `forge site provision` (with the Forge CLI) or the cloud developer signup gets you one in a couple of minutes.

## Built with

Atlassian Forge · UI Kit (`@forge/react`) · Forge LLMs · Rovo (`rovo:agent`, `rovo:skill`, `rovo:mcp`) · Jira REST · Confluence REST v2 · Forge KVS · async events · scheduled triggers · Google News RSS · Jina Reader (feed/article fetching, no API keys) · Remotion + FFmpeg (demo video)
