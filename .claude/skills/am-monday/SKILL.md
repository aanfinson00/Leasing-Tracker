---
name: am-monday
description: Asset Management Monday pulse — tax appeals due, construction follow-ups slipping, capex line items, lease admin tasks, and overdue AM pending items. Combines existing watcher skills with new MCP tools for a one-page operating brief. Use when the user says "AM Monday brief", "asset management pulse", "what AM items need me this week".
user-invocable: true
allowed-tools:
  - Read
  - Write
  - Bash
  - Skill
---

# /am-monday — Asset Management Monday pulse

Mirrors `/leasing-pulse` but on the operating side: pending items, tax
appeals, construction follow-ups, capex risk. Designed to be the first
read on Monday morning for the AM hat.

Auto-saves to `~/Library/Mobile Documents/com~apple~CloudDocs/Claude/am-monday-YYYY-MM-DD.md`.

---

## How to run

### 1. Pull all four data streams in parallel

1. **`list_am_pending_items`** — `open_only: true`, `due_within_days: 14` for high-urgency. Then again with `due_within_days: 30` for moderate.
2. **`list_tax_appeals`** — `open_only: true`, `hearing_within_days: 60` for any hearings up.
3. **`/construction-followup-watcher`** — existing skill for construction-specific items.
4. **`/property-tax-appeal-watcher`** — existing skill for tax appeal staleness checks.

### 2. Compose the brief

```markdown
# AM Monday — {Month} {D}, {YYYY}

## 🔴 This week (due ≤ 14 days)

| Item | Type | Property | Due | Owner | Action |
| --- | --- | --- | --- | --- | --- |
| Q3 GL closing prep | Reporting | Whisper II | Aug 18 | Sarah | Pull GL extract |
| Heat exchanger inspection | Building Monitoring | Royal Gateway B | Aug 19 | Brad | Confirm vendor |

(Cap at 7. Items from list_am_pending_items + construction-followup synthesis.)

## ⚖️ Tax appeals — hearings + status changes

For each open appeal with hearing in next 60 days:

- **{Property}** ({Tax Year}) · Hearing {hearing_date} · Consultant: {consultant_name}
  - Assessed ${val} → Proposed ${val} — projected savings ${savings}
  - Status: {Hearing Scheduled / Under Review}

If empty: "No hearings scheduled in next 60 days. {N} appeals filed; {M} considering."

## 🏗️ Construction follow-ups

(From construction-followup-watcher output, top 5 stalled or overdue items.)

## 📊 AM portfolio quick-stats

- AM pending items open: {N} (vs. {M} last week)
- Tax appeals filed: {N} for tax year {Y}
- Capex items > $100k pending approval: {N}

```

### 3. Length budget

**500 words.** Brief, scannable, actionable.

### 4. Tone

Same operator tone as `/leasing-pulse`. Action verbs. No hedging.

### 5. Auto-save

Write to `~/Library/Mobile Documents/com~apple~CloudDocs/Claude/am-monday-YYYY-MM-DD.md`.

### 6. Edge cases

- **No items in any bucket**: `Quiet AM week. {N} items open, none due in next 14 days. Use the time for proactive tasks.`
- **Watcher skill fails**: note inline, continue with what worked.

---

## Composes with

- `/construction-followup-watcher` — drilled into Section "🏗️"
- `/property-tax-appeal-watcher` — drilled into Section "⚖️"
- `/property-tax-appeal-intake` — when user wants to log a new appeal off the back of this brief
- `/schedule` — run this every Monday 7am
