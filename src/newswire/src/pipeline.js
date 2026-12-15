import { Queue } from "@forge/events";
import { QUEUE_KEY, AUTO_LOOP_LIMIT } from "./lib/constants";
import { getRun, saveRun, appendMemoryEntry, getMemoryEntries, saveSavedCandidate, getSavedCandidate } from "./lib/state";
import { discoverNews } from "./lib/rss";
import { fetchFeedItems } from "./lib/feeds";
import { fetchArticle } from "./lib/reader";
import { askJson } from "./lib/llm";
import { scoutPrompt, triagePrompt, researchPrompt, writerPrompt } from "./lib/prompts";
import { deterministicMatrix, semanticMatrix, verdictFor, critiqueFor } from "./lib/qa";
import { getMemoryDigest } from "./lib/memory";
import { createPage, getPage, upsertPage, appendToPage, resolveSpaceId } from "./lib/confluence";
import { addComment, setStageLabel, createEditorialIssue, getIssueText, transitionIssue, assignIssue } from "./lib/jira";
import { buildPackage } from "./lib/package";
import { escapeHtml, markdownToStorage, jaccard, truncate } from "./lib/text";
import { getConfig, saveConfig } from "./lib/config";

const queue = new Queue({ key: QUEUE_KEY });

// Remembers the last assignee picked in the console as the default for next time.
async function rememberAssignee(accountId, assigneeAccountId) {
  if (!assigneeAccountId) return;
  try {
    const config = await getConfig();
    if (config.defaultAssigneeAccountId !== assigneeAccountId) {
      await saveConfig({ defaultAssigneeAccountId: assigneeAccountId }, accountId);
    }
  } catch {
    // Non-critical: the run itself already carries the assignee.
  }
}

async function enqueue(issueKey, stage) {
  await queue.push({ body: { issueKey, stage } });
}

async function setStage(run, stage) {
  run.stage = stage;
  await saveRun(run);
  await setStageLabel(run.issueKey, stage, { asApp: true });
}

// ---------------------------------------------------------------------------
// Entry points called by the UI resolver
// ---------------------------------------------------------------------------

export async function startRun({ projectKey, accountId, asApp = false, assigneeAccountId = "" }) {
  const config = await getConfig();
  if (!config.jiraProjectKey && !projectKey) throw new Error("Configure a Jira project first.");
  const targetProject = projectKey || config.jiraProjectKey;
  const assignee = assigneeAccountId || config.defaultAssigneeAccountId || "";
  await rememberAssignee(accountId, assigneeAccountId);

  const issueKey = await createEditorialIssue({
    projectKey: targetProject,
    summary: `NewsWire editorial run ${new Date().toISOString().slice(0, 16).replace("T", " ")}`,
    description: "Automated editorial cycle. Watch this ticket for the agent audit trail.",
    asApp,
    // Deliberately unassigned during the cycle; assignment happens at
    // READY_TO_PUBLISH (see write()) so the ticket lands in the assignee's
    // Assigned-to-me only when there is something to publish.
  });

  const run = {
    issueKey,
    stage: "SCOUTING",
    startedAt: new Date().toISOString(),
    startedBy: accountId || "unknown",
    assigneeAccountId: assignee || "",
    configVersion: config.version,
    config,
    candidates: [],
    selectedCandidateId: null,
    recommendedId: null,
    triage: null,
    brief: null,
    briefPageId: null,
    qaHistory: [],
    autoLoops: 0,
    revisionNotes: [],
    package: null,
    finalPageId: null,
  };

  await saveRun(run);
  await addComment(issueKey, "NewsWire run started. Stage: SCOUTING.", { asApp });
  await setStageLabel(issueKey, "SCOUTING", { asApp });
  await enqueue(issueKey, "SCOUT");
  return { issueKey };
}

export async function selectCandidate({ issueKey, candidateId }) {
  const run = await getRun(issueKey);
  if (!run) throw new Error("Run not found.");
  if (run.stage !== "AWAITING_SELECTION") throw new Error(`Run is in ${run.stage}, not awaiting selection.`);

  run.selectedCandidateId = candidateId;
  await setStage(run, "RESEARCHING");
  // Audit-trail comments are posted as the app so they work from every trigger.
  await addComment(issueKey, `Editor selected candidate ${candidateId}.`, { asApp: true });
  await enqueue(issueKey, "RESEARCH");
  return run;
}

export async function approveQa({ issueKey, decision }) {
  const run = await getRun(issueKey);
  if (!run) throw new Error("Run not found.");
  if (run.stage !== "AWAITING_QA_SIGNOFF") throw new Error(`Run is in ${run.stage}, not awaiting QA sign-off.`);

  if (decision === "approve") {
    await setStage(run, "WRITING");
    await enqueue(issueKey, "WRITE");
  } else {
    const last = run.qaHistory[run.qaHistory.length - 1];
    run.revisionNotes = (last?.rows || [])
      .filter((row) => row.status !== "PASS")
      .map((row) => `${row.id}: ${row.reason} (${row.claim})`);
    await setStage(run, "RESEARCHING");
    await enqueue(issueKey, "RESEARCH");
  }
  return run;
}

// Saves one candidate as its own labelled To Do ticket so an editor can
// publish it in a later cycle. Also logged in editorial memory as SAVED so
// Scout does not re-pitch the same story next cycle.
export async function saveForLater({ issueKey, candidateId }) {
  const run = await getRun(issueKey);
  if (!run) throw new Error("Run not found.");

  const candidate = (run.candidates || []).find((item) => item.id === candidateId);
  if (!candidate) throw new Error("Candidate not found in this run.");

  const score = run.triage?.scores?.find((item) => item.candidateId === candidateId);
  const description = [
    candidate.summary || "",
    "",
    `Source: ${candidate.sourceUrl || ""}`,
    score ? `QA score: ${score.total}/50 — ${score.rationale || ""}` : "",
    "",
    `Saved for later from editorial cycle ${issueKey}. Publish it any time from the board (label: newswire-saved-for-later).`,
  ]
    .filter((line) => line !== null && line !== undefined)
    .join("\n");

  const savedIssueKey = await createEditorialIssue({
    projectKey: run.config.jiraProjectKey,
    summary: candidate.title,
    description,
    asApp: true,
    labels: ["newswire-saved-for-later"],
  });

  await saveSavedCandidate(savedIssueKey, {
    candidate,
    score: score || null,
    fromIssueKey: issueKey,
    savedAt: new Date().toISOString(),
  });

  // The parked story leaves the live cycle immediately.
  run.savedCandidateIds = [...(run.savedCandidateIds || []), candidateId];
  await saveRun(run);

  const entry = {
    date: new Date().toISOString().slice(0, 10),
    title: candidate.title,
    decision: "SAVED",
    reason: `Saved for later (QA score ${score?.total ?? "?"}). Ticket ${savedIssueKey}.`,
    issueKey: savedIssueKey,
    negativeKeywords: [],
  };
  await appendMemoryEntry(entry);

  if (run.config.memoryPageId) {
    const snippet = `<p><strong>${escapeHtml(entry.date)}</strong> — ${escapeHtml(entry.title)}: Saved for later. ${escapeHtml(
      entry.reason
    )}</p>`;
    await appendToPage(run.config.memoryPageId, snippet, { asApp: true }).catch(() => {});
  }

  await addComment(issueKey, `Saved for later: "${candidate.title}" → ${savedIssueKey}`, { asApp: true });
  return { savedIssueKey };
}

// Loads a saved topic for the detail view / re-run. Prefers the full payload
// stored at save time; falls back to parsing the Jira ticket description
// (covers stories saved before payloads were stored).
export async function getSavedTopic(savedIssueKey) {
  const stored = await getSavedCandidate(savedIssueKey);
  if (stored?.candidate) {
    return {
      savedIssueKey,
      candidate: stored.candidate,
      score: stored.score || null,
      fromIssueKey: stored.fromIssueKey || null,
      savedAt: stored.savedAt || null,
    };
  }

  const issue = await getIssueText(savedIssueKey);
  const text = issue.text || "";
  const sourceMatch = text.match(/Source:\s*(https?:\/\/\S+)/);
  const scoreMatch = text.match(/QA score:\s*(\d+)\/50\s*[—-]\s*(.+)/);
  const summary = text.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean)[0] || issue.summary;

  return {
    savedIssueKey,
    candidate: {
      id: "c1",
      title: issue.summary,
      summary,
      sourceUrl: sourceMatch ? sourceMatch[1] : "",
      sourceName: "",
      publishedAt: "",
      angle: "",
      whyFit: "Saved for later",
    },
    score: scoreMatch ? { candidateId: "c1", total: Number(scoreMatch[1]), rationale: scoreMatch[2].trim() } : null,
    fromIssueKey: (text.match(/cycle\s+([A-Z]+-\d+)/) || [])[1] || null,
    savedAt: issue.created || null,
    status: issue.status || "",
  };
}

// Starts a fresh cycle from a saved topic, skipping Scout and Triage: the
// editor already chose this story, so the pipeline enters at Research.
export async function markRunComplete({ issueKey }) {
  const run = await getRun(issueKey);
  if (!run) throw new Error("Run not found.");
  const ok = await transitionIssue(issueKey, "Done", { asApp: true });
  if (ok) {
    await addComment(issueKey, "Marked complete from NewsWire.", { asApp: true }).catch(() => {});
  }
  return { ok, issueKey };
}

export async function runSavedTopic({ savedIssueKey, assigneeAccountId = "", accountId = "" }) {
  const saved = await getSavedTopic(savedIssueKey);
  const candidate = saved.candidate;
  if (!candidate?.title) throw new Error("Saved topic has no candidate data.");

  const config = await getConfig();
  const assignee = assigneeAccountId || config.defaultAssigneeAccountId || "";
  await rememberAssignee(accountId, assigneeAccountId);
  const issueKey = await createEditorialIssue({
    projectKey: config.jiraProjectKey,
    summary: `NewsWire editorial run (saved topic ${savedIssueKey})`,
    description: `Started from saved-for-later ticket ${savedIssueKey}: ${candidate.title}`,
    asApp: true,
    // Unassigned until READY_TO_PUBLISH, same as a standard cycle.
  });

  const run = {
    issueKey,
    stage: "RESEARCHING",
    startedAt: new Date().toISOString(),
    startedBy: "saved-for-later",
    assigneeAccountId: assignee || "",
    configVersion: config.version,
    config,
    candidates: [candidate],
    selectedCandidateId: candidate.id,
    recommendedId: candidate.id,
    triage: saved.score
      ? { scores: [saved.score], recommendedId: candidate.id, recommendation: "Restored from a saved-for-later topic chosen by an editor." }
      : null,
    brief: null,
    briefPageId: null,
    qaHistory: [],
    autoLoops: 0,
    revisionNotes: [],
    package: null,
    finalPageId: null,
    savedFrom: savedIssueKey,
  };

  await saveRun(run);
  await addComment(issueKey, `Started from saved topic ${savedIssueKey}. Skipping Scout and Triage — entering at Research.`, { asApp: true });
  await setStageLabel(issueKey, "RESEARCHING", { asApp: true });
  await addComment(savedIssueKey, `News cycle ${issueKey} started from this saved topic.`, { asApp: true }).catch(() => {});
  await transitionIssue(savedIssueKey, "In Progress", { asApp: true });
  await enqueue(issueKey, "RESEARCH");
  return { issueKey };
}

// Discards a cycle still waiting for story selection. Every candidate not
// already saved for later is logged as REJECTED in editorial memory (so
// Scout's digest learns to avoid re-pitching it), and the run moves to the
// terminal DISCARDED stage so the desk clears and Run news cycle returns.
export async function discardCycle({ issueKey }) {
  const run = await getRun(issueKey);
  if (!run) throw new Error("Run not found.");
  if (run.stage !== "AWAITING_SELECTION") {
    throw new Error(`Only a cycle awaiting selection can be discarded (this one is ${run.stage}).`);
  }

  const savedIds = new Set(run.savedCandidateIds || []);
  const remaining = (run.candidates || []).filter((candidate) => !savedIds.has(candidate.id));
  const stopwords = new Set(["with", "from", "that", "this", "onto", "over", "into", "after", "amid", "their"]);

  for (const candidate of remaining) {
    const negativeKeywords = [...new Set(candidate.title.toLowerCase().replace(/[^\w\s-]/g, " ").split(/\s+/))]
      .filter((word) => word.length > 4 && !stopwords.has(word))
      .slice(0, 3);
    await appendMemoryEntry({
      date: new Date().toISOString().slice(0, 10),
      title: candidate.title,
      decision: "REJECTED",
      reason: `Discarded by editor at story selection (cycle ${issueKey}).`,
      issueKey,
      negativeKeywords,
    });
  }

  run.discardedCandidateIds = remaining.map((candidate) => candidate.id);
  run.stage = "DISCARDED";
  run.discardedAt = new Date().toISOString();
  await saveRun(run);
  await setStageLabel(issueKey, "DISCARDED", { asApp: true });

  if (run.config.memoryPageId && remaining.length) {
    const snippet = `<p><strong>${escapeHtml(run.discardedAt.slice(0, 10))}</strong> — Cycle ${escapeHtml(
      issueKey
    )} discarded. Rejected: ${remaining.map((candidate) => escapeHtml(candidate.title)).join("; ")}</p>`;
    await appendToPage(run.config.memoryPageId, snippet, { asApp: true }).catch(() => {});
  }

  await addComment(
    issueKey,
    `Cycle discarded by editor. ${remaining.length} remaining candidate(s) rejected and logged to editorial memory.`,
    { asApp: true }
  );
  return { issueKey, discardedCount: remaining.length };
}

// ---------------------------------------------------------------------------
// Async pipeline
// ---------------------------------------------------------------------------

export async function orchestrator(event) {
  const { issueKey, stage } = event.body || {};
  if (!issueKey || !stage) return;

  const run = await getRun(issueKey);
  if (!run) return;

  try {
    if (stage === "SCOUT") await scout(run);
    else if (stage === "TRIAGE") await triage(run);
    else if (stage === "RESEARCH") await research(run);
    else if (stage === "VERIFY") await verify(run);
    else if (stage === "WRITE") await write(run);
  } catch (error) {
    run.stage = "FAILED";
    run.error = String(error);
    await saveRun(run);
    await setStageLabel(issueKey, "FAILED", { asApp: true }).catch(() => {});
    await addComment(issueKey, `NewsWire failed in ${stage}: ${String(error).slice(0, 800)}`, { asApp: true }).catch(() => {});
    throw error;
  }
}

async function scout(run) {
  await setStage(run, "SCOUTING");
  const memoryDigest = await getMemoryDigest();

  // Per-topic searches (not one pooled OR query) so no single topic can
  // crowd the others out of the slate; results are interleaved round-robin.
  const buckets = [];
  for (const topic of run.config.topics || []) {
    try {
      buckets.push(
        await discoverNews({
          topics: [topic],
          excludeKeywords: run.config.excludeKeywords,
          freshnessHours: run.config.freshnessHours,
        })
      );
    } catch (error) {
      console.log(`topic search failed for "${topic.label}": ${String(error).slice(0, 120)}`);
      buckets.push([]);
    }
  }
  if (!buckets.some((bucket) => bucket.length)) {
    // Fall back to one pooled search if every per-topic query came up empty.
    buckets.push(
      await discoverNews({
        topics: run.config.topics,
        excludeKeywords: run.config.excludeKeywords,
        freshnessHours: run.config.freshnessHours,
      })
    );
  }
  const googleItems = [];
  const maxBucket = Math.max(0, ...buckets.map((bucket) => bucket.length));
  for (let i = 0; i < maxBucket && googleItems.length < 16; i += 1) {
    for (const bucket of buckets) {
      if (bucket[i] && googleItems.length < 16) googleItems.push(bucket[i]);
    }
  }

  // Publisher feeds configured by the newsroom, fetched via the reader proxy.
  const feedItems = [];
  for (const feedUrl of (run.config.rssFeeds || []).slice(0, 5)) {
    try {
      feedItems.push(...(await fetchFeedItems(feedUrl)));
    } catch (error) {
      console.log(`feed fetch failed for ${feedUrl}: ${String(error).slice(0, 150)}`);
    }
  }

  const seenLinks = new Set();
  const seenTitles = new Set();
  const items = [...googleItems, ...feedItems.slice(0, 8)].filter((item) => {
    const titleKey = item.title.toLowerCase();
    if (seenLinks.has(item.link) || seenTitles.has(titleKey)) return false;
    seenLinks.add(item.link);
    seenTitles.add(titleKey);
    return true;
  });
  if (!items.length) throw new Error("No fresh stories found for these topics. Try broader keywords.");

  const result = await askJson(scoutPrompt({ config: run.config, memoryDigest, items }));
  const memory = await getMemoryEntries();
  // Hard dedupe only against published stories. Rejected/saved decisions are
  // guidance for the Scout prompt digest, not automatic vetoes — vetoing on
  // every memory entry starves later cycles down to a single card.
  const published = memory.filter((entry) => entry.decision === "APPROVED");
  const maxCandidates = run.config.maxCandidates || 3;

  let candidates = (result.candidates || [])
    .filter((candidate) => !published.some((entry) => jaccard(candidate.title, entry.title) > 0.72))
    .slice(0, maxCandidates)
    .map((candidate, index) => ({ ...candidate, id: candidate.id || `c${index + 1}` }));

  // Deterministic top-up: if dedupe (or the model) left fewer than a full
  // slate, fill from the raw feed so every cycle deals the full set.
  if (candidates.length < maxCandidates) {
    const usedUrls = new Set(candidates.map((candidate) => candidate.sourceUrl));
    const usedTitles = candidates.map((candidate) => candidate.title);
    for (const item of items) {
      if (candidates.length >= maxCandidates) break;
      if (usedUrls.has(item.link)) continue;
      if (usedTitles.some((title) => jaccard(item.title, title) > 0.72)) continue;
      if (published.some((entry) => jaccard(item.title, entry.title) > 0.72)) continue;
      candidates.push({
        id: `c${candidates.length + 1}`,
        title: item.title,
        summary: item.description || item.title,
        sourceUrl: item.link,
        sourceName: item.sourceName || "",
        publishedAt: item.pubDate || "",
        angle: "Top-up from today's feed (matches niche keywords)",
        whyFit: "Added to complete the candidate slate",
      });
      usedUrls.add(item.link);
      usedTitles.push(item.title);
    }
    candidates = candidates.map((candidate, index) => ({ ...candidate, id: `c${index + 1}` }));
  }

  if (!candidates.length) throw new Error("Every candidate was too similar to a past story. Add a new topic.");

  // Real momentum/corrobation signal: for each shortlisted story, search for
  // related recent coverage. coverageCount feeds Triage scoring; the top
  // related items become extra Research sources so QA verifies across outlets.
  const enriched = [];
  for (const candidate of candidates) {
    let coverageCount = 0;
    let relatedCoverage = [];
    try {
      // Distinctive-term OR search: a quoted full headline matches almost
      // nothing, and an AND of every word matches almost nothing either.
      // OR-ing the longest salient words surfaces same-story coverage,
      // which we then filter by title relatedness.
      const stopwords = new Set(["with", "from", "that", "this", "onto", "over", "into", "after", "amid", "their", "will"]);
      const terms = [...new Set(candidate.title.replace(/[^\w\s-]/g, " ").split(/\s+/).filter((w) => w.length > 4 && !stopwords.has(w.toLowerCase())))]
        .sort((a, b) => b.length - a.length)
        .slice(0, 5);
      const related = await discoverNews({
        rawQuery: terms.map((term) => `"${term}"`).join(" OR "),
        excludeKeywords: [],
        freshnessHours: run.config.freshnessHours || 72,
      });
      const distinct = related.filter((item) => item.link !== candidate.sourceUrl);
      // Same-story coverage carries different headlines, so title similarity
      // is the wrong relevance test. Sharing at least two of the candidate's
      // salient terms is the signal that an item covers the same story.
      const termSet = new Set(terms.map((term) => term.toLowerCase()));
      const overlap = (item) =>
        [...termSet].filter((term) => item.title.toLowerCase().includes(term)).length;
      const relevant = distinct
        .map((item) => ({ item, overlap: overlap(item) }))
        .filter((entry) => entry.overlap >= 2 && jaccard(entry.item.title, candidate.title) < 0.92)
        .sort((a, b) => b.overlap - a.overlap)
        .map((entry) => entry.item);
      coverageCount = relevant.length;
      relatedCoverage = relevant
        .slice(0, 2)
        .map((item) => ({
          title: item.title,
          link: item.link,
          pubDate: item.pubDate,
          sourceName: item.sourceName,
          description: item.description,
        }));
      console.log(
        `coverage "${candidate.title}": raw=${related.length} distinct=${distinct.length} relevant=${relevant.length} picked=${relatedCoverage.length}`
      );
    } catch (error) {
      console.log(`coverage search failed for "${candidate.title}": ${String(error).slice(0, 150)}`);
    }
    enriched.push({ ...candidate, coverageCount, relatedCoverage });
  }

  run.candidates = enriched;
  await setStage(run, "TRIAGE");
  await addComment(
    run.issueKey,
    `Scout found ${candidates.length} candidates:\n${candidates
      .map((candidate, index) => `${index + 1}. ${candidate.title} — ${candidate.sourceUrl}`)
      .join("\n")}`,
    { asApp: true }
  );
  await enqueue(run.issueKey, "TRIAGE");
}

async function triage(run) {
  await setStage(run, "TRIAGE");
  const result = await askJson(triagePrompt({ config: run.config, candidates: run.candidates }));
  const scores = result.scores || [];
  const best = scores.slice().sort((a, b) => (b.total || 0) - (a.total || 0))[0];
  const recommendedId = result.recommendedId || best?.candidateId || run.candidates[0].id;

  run.triage = result;
  run.recommendedId = recommendedId;

  if (run.config.gates.storySelection === "HUMAN") {
    await setStage(run, "AWAITING_SELECTION");
    await addComment(
      run.issueKey,
      `QA triage recommends ${recommendedId}: ${result.recommendation || ""}\nScorecard:\n${scores
        .map((score) => {
          const coverage = run.candidates.find((c) => c.id === score.candidateId)?.coverageCount;
          return `${score.candidateId}: total ${score.total} (${score.rationale || ""})${coverage !== undefined ? ` · related coverage: ${coverage}` : ""}`;
        })
        .join("\n")}\nWaiting for the editor to choose in the NewsWire console.`,
      { asApp: true }
    );
    return;
  }

  run.selectedCandidateId = recommendedId;
  await setStage(run, "RESEARCHING");
  await addComment(run.issueKey, `QA triage selected ${recommendedId} in autonomous mode.`, { asApp: true });
  await enqueue(run.issueKey, "RESEARCH");
}

async function research(run) {
  await setStage(run, "RESEARCHING");
  const candidate =
    run.candidates.find((item) => item.id === run.selectedCandidateId) || run.candidates[0];
  if (!candidate) throw new Error("No candidate selected.");

  const primary = await fetchArticle(candidate.sourceUrl, candidate.summary);
  const sources = [
    {
      url: primary.url || candidate.sourceUrl,
      title: candidate.title,
      text: primary.text || candidate.summary,
      fetched: primary.ok,
    },
  ];

  // Corroborating outlets found by Scout's coverage search (same story,
  // different publishers) so QA verifies across sources, not one article.
  for (const related of (candidate.relatedCoverage || []).slice(0, 2)) {
    const fetched = await fetchArticle(related.link, related.description || "");
    sources.push({
      url: fetched.url || related.link,
      title: related.title,
      text: fetched.text || related.description || "",
      fetched: fetched.ok,
    });
  }

  console.log(`research sources for ${run.issueKey}: ${sources.map((s) => `${s.fetched ? 1 : 0}:${s.text.length}`).join(",")}`);
  const result = await askJson({ ...researchPrompt({ config: run.config, candidate, sources, revisionNotes: run.revisionNotes }), maxTokens: 8000 });
  run.brief = { ...result, fetchedSources: sources, candidate };
  run.revisionNotes = [];

  const storage = `<h1>Research brief: ${escapeHtml(candidate.title)}</h1>
<p><strong>Thesis:</strong> ${escapeHtml(result.thesis || "")}</p>
<h2>Claims and evidence</h2>
<table><tbody>${(result.claims || [])
    .map(
      (claim) =>
        `<tr><td>${escapeHtml(claim.id || "")}</td><td>${escapeHtml(claim.text || "")}</td><td><a href="${escapeHtml(
          claim.sourceUrl || ""
        )}">source</a></td><td>${escapeHtml(claim.quote || "")}</td></tr>`
    )
    .join("")}</tbody></table>
<h2>First draft</h2>
${markdownToStorage(result.draft || "")}`;

  const page = await upsertPage({
    spaceId: run.config.confluenceSpaceId || (await resolveSpaceId(run.config.confluenceSpaceKey, { asApp: true })),
    title: truncate(`Brief: ${candidate.title}`, 240),
    storage,
    parentId: run.config.newsroomParentPageId,
    asApp: true,
  });
  run.briefPageId = page.id;

  await setStage(run, "VERIFYING");
  await addComment(run.issueKey, `Research brief ready: ${result.claims?.length || 0} claims. Brief page ${page.id}.`, {
    asApp: true,
  });
  await enqueue(run.issueKey, "VERIFY");
}

async function verify(run) {
  await setStage(run, "VERIFYING");
  const claims = run.brief?.claims || [];
  const sources = run.brief?.fetchedSources || [];

  let rows = deterministicMatrix({ claims, sources });
  rows = await semanticMatrix({ config: run.config, draft: run.brief?.draft || "", rows, sources });

  const verdict = verdictFor(rows, run.config.qa?.strict !== false);
  const attempt = run.qaHistory.length + 1;
  run.qaHistory.push({ attempt, verdict, rows, at: new Date().toISOString() });

  await addComment(
    run.issueKey,
    `QA attempt ${attempt}: ${verdict}\n${rows
      .map((row) => `[${row.status}] ${row.id}: ${row.claim} — ${row.reason}`)
      .join("\n")}`,
    { asApp: true }
  );

  if (verdict === "DECLINED") {
    const maxLoops = run.config.qa?.maxAutoLoops ?? AUTO_LOOP_LIMIT;
    if (run.autoLoops < maxLoops) {
      run.autoLoops += 1;
      run.revisionNotes = critiqueFor(rows);
      await setStage(run, "RESEARCHING");
      await addComment(run.issueKey, `Auto-revision ${run.autoLoops}/${maxLoops} started.`, { asApp: true });
      await enqueue(run.issueKey, "RESEARCH");
      return;
    }
    await setStage(run, "AWAITING_QA_SIGNOFF");
    await addComment(run.issueKey, "Auto-revision limit reached. A human editor must decide.", { asApp: true });
    return;
  }

  if (run.config.gates.qaFactCheck === "HUMAN") {
    await setStage(run, "AWAITING_QA_SIGNOFF");
    await addComment(run.issueKey, "QA approved. Waiting for human sign-off.", { asApp: true });
    return;
  }

  await setStage(run, "WRITING");
  await enqueue(run.issueKey, "WRITE");
}

async function write(run) {
  await setStage(run, "WRITING");
  const candidate = run.brief?.candidate || run.candidates[0];

  let styleGuide = "No style guide configured.";
  if (run.config.styleGuidePageId) {
    try {
      const page = await getPage(run.config.styleGuidePageId, { asApp: true });
      styleGuide = truncate(page.body?.storage?.value || "", 8000);
    } catch {
      // Keep the fallback; the writer can still work.
    }
  }
  const pastArticles = await getMemoryDigest(8);

  // The writer needs the approved claims/draft, not the raw fetched article text.
  const { fetchedSources, ...briefForWriter } = run.brief || {};
  const result = await askJson({
    ...writerPrompt({ config: run.config, brief: briefForWriter, styleGuide, pastArticles }),
    maxTokens: 8000,
  });
  const pkg = buildPackage(result);
  run.package = pkg;

  const page = await createPage({
    spaceId: run.config.confluenceSpaceId || (await resolveSpaceId(run.config.confluenceSpaceKey, { asApp: true })),
    title: truncate(`Draft: ${result.headline || candidate.title}`, 240),
    storage: markdownToStorage(result.bodyMarkdown || ""),
    parentId: run.config.newsroomParentPageId,
    asApp: true,
  });
  run.finalPageId = page.id;

  const entry = {
    date: new Date().toISOString().slice(0, 10),
    title: candidate.title,
    decision: "APPROVED",
    reason: "QA approved and a publication draft was created.",
    issueKey: run.issueKey,
    negativeKeywords: [],
  };
  await appendMemoryEntry(entry);

  // Assignment happens now — at READY_TO_PUBLISH — so the ticket appears in
  // the chosen editor's Assigned-to-me only when there is an article to publish.
  if (run.assigneeAccountId) {
    await assignIssue(run.issueKey, run.assigneeAccountId, { asApp: true });
  }

  // A cycle started from a saved topic closes that backlog ticket once the
  // draft exists, so it leaves To Do / the Saved For Later tab.
  if (run.savedFrom) {
    await transitionIssue(run.savedFrom, "Done", { asApp: true });
    await addComment(run.savedFrom, `Published as draft page ${page.id} in cycle ${run.issueKey}.`, { asApp: true }).catch(() => {});
  }

  if (run.config.memoryPageId) {
    const snippet = `<p><strong>${escapeHtml(entry.date)}</strong> — ${escapeHtml(entry.title)}: ${escapeHtml(
      entry.decision
    )}. ${escapeHtml(entry.reason)} (${escapeHtml(run.issueKey)})</p>`;
    await appendToPage(run.config.memoryPageId, snippet, { asApp: true }).catch(() => {});
  }

  await setStage(run, "READY_TO_PUBLISH");
  await addComment(
    run.issueKey,
    `Publication draft created: ${page.id}\nHeadline: ${result.headline}\nThe CMS package is available in the NewsWire console.`,
    { asApp: true }
  );
}
