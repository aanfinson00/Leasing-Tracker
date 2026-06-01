---
name: renewal-prep
description: For a tenant approaching lease expiration, pulls their current lease terms, activity history, comparable lease comps, and any matching 2H25 Reval UW assumption — then drafts a renewal LOI proposal with suggested terms + delta from current lease. Use when the user says "prep for X renewal", "draft renewal terms for tenant X", or "what should I offer X for the new term?".
user-invocable: true
allowed-tools:
  - Read
  - Write
  - Bash
---

# /renewal-prep <tenant> — Renewal LOI prep brief

Pulls everything you need to walk into a renewal conversation in <30
seconds. Lands on a recommended LOI term sheet with the delta from
their current deal so you can negotiate from data not memory.

Auto-saves to `~/Library/Mobile Documents/com~apple~CloudDocs/Claude/renewal-prep-{slug}-YYYY-MM-DD.md`.

---

## Input

Tenant name (substring is fine — the skill resolves to the rent_roll row).

## How to run

### 1. Resolve the tenant

Call `list_rent_roll` and find the row(s) matching the tenant name
(case-insensitive substring). If multiple matches, prompt the user to
pick one. If none, error out clearly.

Note: this skill is for **existing tenants** (rent_roll rows). For new
prospects use `/prospect-intake` instead.

### 2. Pull the four data streams

1. **`list_rent_roll`** — full row for the matched tenant. Captures current rent, term, end date, free rent, TI, SF.
2. **`list_activities`** — `parent_type: 'rentroll'`, `parent_id: {tenant rent_roll id}`, all history. Gives recent posture, last touchpoint.
3. **`find_comparable_leases`** — if the rent_roll row has a linked deal (via deal_id text or projectUuid), pass that deal's id. Falls back to `list_lease_comps` filtered to the tenant's market if no deal link.
4. **`list_uw_assumptions`** — filter by the project_uuid of the tenant's space. Surfaces the Reval UW row(s) for comparison.

### 3. Compose the brief

```markdown
# Renewal Prep — {Tenant Name}
{Project Name} · {Building} · {Space Code} · {SF} SF

## Current lease

- Term: {lease_start} → {lease_end} ({term} months total, {N} months remaining)
- In-place rent: ${psf}/SF/yr ({rent_type})
- Last reval UW: ${last_reval}/SF
- Free rent: {N} months
- TIs: ${ti}/SF
- Escalations: {pct}%
- Status: occupied / month-to-month / expiring soon

## Recent touchpoints (last 6 months)

- {date} — {summary}
- (last 5 max, oldest at bottom)

## Market comps ({market})

| Property | Tenant | SF | Term | Base Rent | TI | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| (top 5 most-relevant from find_comparable_leases) | | | | | | |

Pick 5 from the unranked set returned by the tool. Prefer:
- Same building type (cross-dock / rear-load / front-load) when known
- Within 30% SF of subject
- Signed in last 18 months

## 2H25 Reval UW reference

If a matching uw_assumption row exists:
- Trended rent target: ${trended}/SF
- Lease term: {months}mo
- Free rent: {months}mo
- TIs: ${ti}/SF
- LCs: {pct}%
- Escalations: {pct}%

If no matching row: note "No Reval UW assumption recorded for this project — proceed on comps."

## Recommended LOI terms

| Term | Current | Recommend | Δ |
| --- | --- | --- | --- |
| Base rent ($/SF/yr) | ${cur} | ${rec} | {+/-} |
| Lease term (months) | {cur} | {rec} | {+/-} |
| Free rent (months) | {cur} | {rec} | {+/-} |
| TI ($/SF) | ${cur} | ${rec} | {+/-} |
| Escalations (%) | {cur}% | {rec}% | {+/-} |

Rationale (2-3 sentences): cite market comp + Reval UW basis. Be specific about what the data says, not what the tenant might want.

## Draft talking points

- 3-5 bullets the user can use verbatim in the renewal call/email
```

### 4. Length budget

**800 words.** This is a deep-dive brief, not a daily pulse.

### 5. Auto-save

Write to `~/Library/Mobile Documents/com~apple~CloudDocs/Claude/renewal-prep-{tenant-slug}-{YYYY-MM-DD}.md`. Slug = lowercase tenant name with non-alphanumerics → `-`.

### 6. Edge cases

- **Tenant not found**: list near-matches and ask user to pick.
- **No lease expiration / M2M**: still useful — note month-to-month status, push for re-doc.
- **No comps in market**: note "Comp set thin — only N comps in {market}. Recommendation based on Reval UW + subject's history."

---

## Composes with

- `/lease-abstract-from-pdf` — if user has a lease PDF, abstract terms first, then run this
- `/get-status-update <tenant>` — after the brief, log a touchpoint
