---
name: draft-ic-memo
description: Draft an Investment Committee memo for a project. Gathers project data, deals, scenarios, comps, memo-flagged market updates, and semantically similar past deals — then drafts a structured memo with default sections (Exec Summary, Project Overview, Market Context, Comparable Set, Underwriting Snapshot, Risk Factors, Recommendation). Use when the user says "draft IC memo for X", "memo for project Y", "prep IC for Z", or wants a memo skeleton from accumulated data.
user-invocable: true
allowed-tools:
  - Read
  - Write
  - Bash
---

# /draft-ic-memo <project> — Investment Committee memo draft

Composes a first-pass IC memo from everything the database knows about
a project, plus semantic recall of similar past deals via the embedding
corpus. Output is structured markdown — you edit, you sign off.

Auto-saves to `~/Library/Mobile Documents/com~apple~CloudDocs/Claude/ic-memo-{project-slug}-YYYY-MM-DD.md`.

---

## Input

Project name, project code, or projectId (uuid). Substring matching ok.

## How to run

### 1. Resolve the project

Call `list_projects` and find the match by name or project_code. If
multiple ambiguous, list them and ask the user. Capture `project.id`.

### 2. Gather material

Call `gather_ic_memo_material` with `projectId`. Optionally pass
`assetTypeHint` if the user specified one (e.g. "Industrial NN") —
otherwise the tool infers from child buildings.

This returns a structured envelope keyed by intended memo section.
Don't draft yet — read the whole envelope first, identify gaps, and
note what's thin (e.g. "no scenarios yet", "no memo-flagged market
updates for this submarket").

### 3. Pull supplemental context (parallel where independent)

- If `sections.comparable_set.lease_comps` is sparse (<3), call
  `find_similar` with `query` = "{assetType} leases in {market}
  {totalSF}±20% SF" and `filterTypes: ['lease_comp']` to surface more.
- If `sections.market_context.memo_flagged_updates` is empty, call
  `list_market_updates` with `market` + `assetType` filters (no
  `icHighlightOnly`) and pick the most relevant 3-5 to cite — flag
  to the user in the memo that these weren't pre-curated.
- If `sections.recommendation.similar_past_deals` has matches, pull
  full deal rows via `list_deals` filtered by those uuids so you can
  cite concrete outcomes.

### 4. Compose the memo

Use the structure below. Keep prose tight — IC reads 50 memos, brevity
wins. Pull specific numbers from the envelope; never invent.

```markdown
# IC Memo — {project.name}
{project.project_code} · {project.market}{ · {project.submarket} } · {assetType}
Prepared by Claude · {YYYY-MM-DD}

## Executive Summary
- {deal_count} active deal(s) · {building_count} building(s) · {active_tenant_count} occupied
- Headline ask: {if scenarios exist, cite the leading scenario's IRR / NPV / effective rent}
- Recommendation: {APPROVE / PASS / DEFER — pulled from your judgment after reading sections below}

## Project Overview
{1-2 paragraphs on the project: location, scale, current state. Pull from
project + buildings + rent_roll.}

## Market Context
{2-3 paragraphs synthesizing memo_flagged_updates. Cite source + observed_date
in parentheses. If the user has accumulated a thick set of icHighlight=true
items, the storyline writes itself. If thin, flag gaps explicitly.}

Key observations:
- {Source · YYYY-MM-DD} — {title}: {one-line takeaway from observation}
- {…}

## Comparable Set
| Property | Tenant | Signed | SF | Rent PSF | Term | TI PSF | Notes |
|---|---|---|---|---|---|---|---|
{rows from sections.comparable_set.lease_comps — prefer most recent, highest confidence}

Sales comps for cap-rate context:
{1-2 lines per sales comp citing PSF + cap rate}

## Underwriting Snapshot
{For each scenario, a row: name · base rent PSF · term · TI · NPV · IRR.
If multiple scenarios, identify the "lead" and explain why the others.}

## Risk Factors
{Synthesize from activities_recent + stalled_pending_items + any obvious gaps:
sparse comps in this submarket, thin tenant credit signal, etc. Honest tone.}

## Recommendation
{Your call + the one-line rationale. Cite the strongest evidence.
If similar_past_deals surfaced relevant precedent, name them and what happened.}

---

### Material used
- gather_ic_memo_material(projectId={project.id})
- {any find_similar / list_market_updates calls you made}
- corpus refreshed: {sections.market_context.memo_flagged_updates[0].refreshed_at if present}
```

### 5. Save + summarize

Write the markdown to the auto-save path above. Then print to the user:
- Headline (project name + recommendation)
- 1-3 most important gaps the user should fill before sending to IC
- File path

## Notes

- If `gather_ic_memo_material` returns empty `memo_flagged_updates` AND
  the user has no icHighlight-tagged observations in `list_market_updates`,
  prompt them to log market context before drafting — the memo will be
  weak without it.
- Never fabricate numbers. If a scenario's IRR isn't in the results blob,
  say "underwriting scenario exists but no IRR calculated yet" rather than
  guessing.
- The embedding-based `similar_past_deals` is best-effort — if the corpus
  hasn't been backfilled (run `npx tsx scripts/backfill-embeddings.ts`),
  the gather tool returns an empty list; note that to the user.
