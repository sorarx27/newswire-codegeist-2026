# NewsWire — Privacy Policy

**Effective date:** 13 December 2026
**App:** NewsWire (Atlassian Forge app)
**App owner / contact:** Gerhard Homveld — ghomveld01@gmail.com

NewsWire is an editorial-assistance app for Atlassian Jira and Confluence. It
helps a newsroom or content team discover story candidates, triage them,
research a story, verify factual claims, and draft an article package. This
policy explains what data NewsWire processes, where it goes, and how long it
is kept.

## 1. Data the app processes

When you install and use NewsWire on your Atlassian site, the app processes:

- **Account identifiers** — your Atlassian account ID, recorded when settings
  are saved or a run is started, for audit purposes.
- **Site structure identifiers** — Jira project keys and Confluence space/page
  IDs you select in the app settings.
- **Editorial configuration** — publication name, niche, topics and keywords,
  excluded keywords, approval-gate settings, and schedule settings.
- **Editorial run data** — story candidates and their source URLs, research
  briefs and claim/evidence tables, QA verification results, article packages
  (HTML/Markdown drafts), and an editorial-memory log of approved/rejected
  story decisions.
- **Content you provide or the app retrieves** — text from your Confluence
  style guide and past articles (read with your permissions), and text of
  public web articles fetched during research.

The app does **not** collect passwords, payment details, or special-category
personal data, and it does not run advertising or third-party tracking.

## 2. Where data goes

- **Atlassian (hosting):** NewsWire runs on Atlassian Forge. Configuration,
  run state, and memory are stored in Forge hosted storage associated with
  your Atlassian site. Jira tickets/comments and Confluence pages created by
  the app live entirely inside your Atlassian site.
- **News discovery (Google News RSS):** topic keywords from your settings are
  sent as a search query to fetch current headlines.
- **Article retrieval (Jina Reader):** URLs of candidate articles are sent to
  this service to fetch readable article text.
- **AI models (Atlassian Forge LLMs):** prompts containing your configuration,
  your style-guide excerpts, and fetched article text are sent to
  Atlassian-hosted language models to generate candidate picks, research
  briefs, verification results, and article drafts. Model processing is
  governed by Atlassian's terms and acceptable-use policies.

No data is sold, and no data is shared with advertisers or data brokers.

## 3. How long data is kept

Data is kept in your site's Forge storage for as long as the app remains
installed and you continue to use it, so the editorial desk can retain its
memory across runs. You may request earlier deletion at any time (see §5).
Uninstalling the app removes the app from your site; directly stored app data
is deleted in line with Atlassian's Forge data-lifecycle policy.

## 4. Your responsibilities

Only install NewsWire on sites where you are authorised to do so. Do not paste
secrets, credentials, or confidential personal data into topics, settings, or
pages the app reads. Article sources retrieved by the app are public web
content; review drafts before publishing them in your own publication channels.

## 5. Your rights and contact

You may request access to, correction of, or deletion of the data described
above at any time by contacting **ghomveld01@gmail.com**. We will respond to
verified requests from the site's admins or affected users. Because storage is
tied to your Atlassian installation, deletion requests are actioned on the
installed instance.

## 6. Children

NewsWire is intended for professional users and is not directed at children.

## 7. Changes

If this policy changes materially, the effective date above will be updated
and the new version will be published at the same URL.

*NewsWire is a Codegeist 2026 hackathon project. This policy describes the
current V0.1 app as deployed.*
