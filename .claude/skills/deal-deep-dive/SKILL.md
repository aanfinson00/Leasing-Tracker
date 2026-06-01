---
name: deal-deep-dive
description: Single-deal dossier — project context + space + tenant background + comps + Reval UW + scenario history + activity log + SharePoint files. Use when the user says "deep dive on deal X", "everything we know about X", "brief me on X before my call", or wants comprehensive prep for a single deal.
user-invocable: true
allowed-tools:
  - Read
  - Write
  - Bash
---

# /deal-deep-dive <deal> — Single-deal dossier

Pulls everything Claude can see about one deal into a structured brief.
Designed to be read before a call/meeting on a specific deal.

Auto-saves to `~/Library/Mobile Documents/com~apple~CloudDocs/Claude/deal-deep-dive-{slug}-YYYY-MM-DD.md`.

---

## Input

Deal name, tenant name, or dealId (text or UUID). Substring matching is fine.

## How to run

### 1. Resolve the deal

Call `list_deals` and find the match. If multiple, prompt the user.
Use `search` MCP tool to also check rent_roll if the input doesn't
match a deal — they might be asking about an executed tenant.

### 2. Pull every relevant stream (parallel)

1. **`list_deals`** — full deal row
2. **`get_project_summary`** — full project dossier (buildings, spaces, other deals, rent roll, rollups)
3. **`list_activities`** — `parent_type: 'deal'`, `parent_id: {deal.id}`. All history.
4. **`list_scenarios`** — `deal_id: {deal.id}`. UW history.
5. **`find_comparable_leases`** — `deal_id: {deal.id}`. Comp universe.
6. **`list_uw_assumptions`** — filter by `project_uuid` if set. Reval UW reference.
7. **`list_sharepoint_files`** — if `deal.sharepointUrl` is set, list files in the folder. (Tool will return error if SharePoint env vars not configured — note in output, continue.)
8. **`find_contact`** — for `prospect_tenant` + `broker_rep`, pull contact records.

### 3. Compose the dossier

```markdown
# Deal Deep-Dive — {deal.dealName}
{prospect_tenant} · {project_name} · {building} · {space_id} · {target_sf} SF

## TL;DR

3-bullet summary at the top:
- Stage + days in pipeline (from status + last_updated)
- Current ask vs. project Reval UW target
- One blocker or next action

## Deal terms (current)

| Field | Value |
| --- | --- |
| Tenant | {prospect_tenant} |
| Broker | {broker_rep} |
| Target SF | {min_sf} – {max_sf} |
| Target rent | ${target_rent}/SF |
| Last Reval UW rent | ${last_reval_uw_rent}/SF |
| Proposed term | {proposed_term_months} mo |
| Free rent | {free_rent_months} mo |
| TIs | ${ti_per_sf}/SF — {ti_note} |
| Probability | {probability_pct}% |
| Expected start | {expected_start} |
| Priority | {priority} |
| Status | {status} (since {last_updated}) |

## Project context

(From get_project_summary)

- **{Project Name}** ({project_code}) · {market} · {city}
- {building_count} buildings, {space_count} spaces, {total_nra_sf} SF NRA
- Current occupancy: {occupancy_pct}%
- Weighted avg in-place rent: ${weighted_avg_rent_psf}/SF
- Other active deals in this project: {N} ({names})

## Activity history (last 10)

| Date | Type | Author | Summary |
| --- | --- | --- | --- |
| ... | ... | ... | ... |

## UW scenarios

If `list_scenarios` returns results:

| Name | Updated | Base rent | Term | Free rent | TI | Headline outcome |
| --- | --- | --- | --- | --- | --- | --- |

If empty: "No saved scenarios. Open Lease Calc to build one."

## Comparable leases ({market})

Top 5 from `find_comparable_leases`. Same selection logic as `/renewal-prep`:
- Same building type when known
- Within 30% SF of subject
- Recent (last 18 mo)

## 2H25 Reval UW reference

If a matching `uw_assumption` row exists for this project:
- Show all rows (this project may have multiple GLCP rows for different suites)
- Highlight which row best matches THIS deal by space + tenant

## SharePoint files

If `deal.sharepointUrl` set and `list_sharepoint_files` succeeds:
- Bullet list of files: name · size · last modified
- Flag anything that looks like a lease (filename matches `lease|loi|amendment`)

If env vars missing: "SharePoint integration not yet configured — see docs/SHAREPOINT_MCP_SETUP.md"

## Suggested next steps

3-5 bullets. Operator voice. Specific.
```

### 4. Length budget

**1500 words.** This is the deep-dive — comprehensive is the point.

### 5. Auto-save

Write to `~/Library/Mobile Documents/com~apple~CloudDocs/Claude/deal-deep-dive-{deal-slug}-{YYYY-MM-DD}.md`.

### 6. Edge cases

- **Deal not found**: search rent_roll instead, suggest user wants `/renewal-prep` if they're asking about an executed tenant.
- **Missing data**: omit empty sections rather than padding.
- **Multiple matches**: prompt user to pick, include the dealId / dealName / status of each candidate.

---

## Composes with

- `/get-status-update <deal>` — pulls Gmail context to fold in
- `/renewal-prep <tenant>` — sister skill for executed tenants
- `/lease-abstract-from-pdf` — when the SharePoint folder has a lease PDF, abstract it first
