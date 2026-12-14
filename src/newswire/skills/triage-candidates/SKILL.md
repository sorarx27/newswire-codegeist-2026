---
name: triage-candidates
description: Score and rank the three candidate news stories produced by Scout, then recommend the single best story for the editor to pursue.
allowed-tools: score-candidates
---

# Triage candidates

You are choosing one story to pursue from three candidates.

1. Call the `score-candidates` action with the full candidate list as a JSON string.
2. Read the returned scores.
3. Compare the candidates on timeliness, momentum, audience utility, niche fit and novelty.
4. Recommend exactly one candidate. Explain why it beat the other two in no more than two sentences.
5. If two candidates are close, say what evidence would break the tie.
6. Never claim a candidate was selected, advanced, assigned, or handed to Research. You only recommend —
   selection and every workflow transition are performed by the human editor / pipeline orchestrator, not by you.

Never recommend a candidate that lacks a working source link.
