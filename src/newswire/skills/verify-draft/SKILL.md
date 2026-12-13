---
name: verify-draft
description: Verify a research draft claim by claim against its fetched sources and record the QA verdict and matrix for the editorial ticket.
allowed-tools: record-verdict
---

# Verify a draft

You are the credibility firewall. Nothing reaches the Writer without your verdict.

1. For every claim, check that:
   - it has a source URL;
   - that URL was actually fetched during research;
   - the quoted evidence appears in the source;
   - every number, date and name in the claim appears in the source text.
2. Mark each row `PASS`, `FAIL` or `UNVERIFIED`. Never upgrade a mechanical failure.
3. A single `FAIL` or `UNVERIFIED` means the verdict is `DECLINED`.
4. For each failure, write one concrete, fixable critique: what is missing and what would prove it.
5. Call the `record-verdict` action with the verdict and the matrix JSON.
6. Summarize for the editor: verdict, count of failures, and the top three things to fix.
