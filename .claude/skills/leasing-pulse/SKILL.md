---
name: leasing-pulse
description: Daily leasing brief — vacant spaces + stale prospects + active LOIs aging + lease expirations next 90 days, synthesized into a one-page priority list. Use when the user asks for the "daily pulse", "what should I focus on today", "leasing briefing", or runs a recurring schedule.
user-invocable: true
allowed-tools:
  - Read
  - Write
  - Bash
  - Skill
---

# /leasing-pulse — Daily leasing brief

Operator-style morning brief for the leasing pipeline. Highlights what's
ripe for action TODAY across vacant spaces, stale prospects, aging LOIs,
and near-term expirations.

Auto-saves to `~/Library/Mobile Documents/com~apple~CloudDocs/Claude/leasing-pulse-YYYY-MM-DD.md`
in addition to rendering in chat.

---

## How to run

### 1. Pull the four data streams (parallel where possible)

Call these MCP tools via the leasing-tracker connector:

1. **`vacant_spaces`** — limit 100, sorted by area_sf desc. Optionally filter by `min_sf: 20000` to skip tiny suites.
2. **`list_deals`** — pull all deals where status IS NOT 'Executed' / 'Lost'. Use the existing `/stale-prospect-flagger` skill if you want stale-only.
3. **`list_activities`** — `since_date` = 14 days ago, `type: 'status-change'` to detect LOIs/proposals that moved recently. Cross-reference deal status.
4. **`expiring_leases`** — `months: 3` for near-term renewal pressure.

### 2. Compose the brief

Use exactly this structure. Drop any empty section rather than padding.

```markdown
# Leasing Pulse — {Weekday}, {Month} {D}, {YYYY}

## 🔴 Act today

| Item | Where | Days/$ at stake | Suggested action |
| --- | --- | --- | --- |
| Acme LOI sitting since 5/12 | Pipeline · Whisper II | 14d idle | Chase Acme broker for response |
| Beltway 8 Bldg 1 — 155k SF vacant | Vacant | $1.4M ann at $9 | Push Stream + JLL re tour |

(Cap at 5 rows. Pick highest leverage.)

## 🟠 Near-term renewals (next 90 days)

- **Bell Equipment** at Mount Holly — ends 8/15. Send renewal LOI by end of week.
- **TAS Energy** at Beltway 8 Bldg 1 — ends 9/30. Schedule walkthrough.

(Bullet, not table. Cap at 7.)

## 🏢 Vacant + ready

Top 5 by SF or by market priority:

- Whisper II Bldg 1 — 24k SF (rear-load, $11.25 trended)
- Royal Gateway A1 — 70k SF (front-load, $8.15 trended)

## 📈 Quick stats

- Pipeline: {N} active deals, {M} LOIs out, {K} proposals pending
- Vacant SF (portfolio): {sf} ({pct}% vacancy)
- Activity last 7d: {N} new entries

```

### 3. Length budget

**500 words hard ceiling.** A brief that gets read > a brief that's comprehensive.

### 4. Tone

Operator. *"Chase Acme broker today"* not *"It may be advisable to follow up with Acme's broker."*

### 5. Auto-save

After rendering in chat, also write the same markdown to:

```
~/Library/Mobile Documents/com~apple~CloudDocs/Claude/leasing-pulse-YYYY-MM-DD.md
```

Use the Write tool. If a file already exists for today, overwrite it.

### 6. Edge cases

- **Quiet day** (everything zero): `Quiet pipeline. {N} deals all current, {SF} vacant. Nothing on fire.` Don't fabricate urgency.
- **MCP tool fails**: note the failure inline, continue with remaining sections.
- **First run / sparse data**: be honest, brief gets more useful as data accumulates.

---

## Composes with

- `/stale-prospect-flagger` — drop into the 🔴 section for richer detail
- `/lease-expiration-watcher` — alternate source for the 🟠 section
- `/get-status-update <deal>` — natural follow-up on any 🔴 row
- `/schedule` — run this every weekday at 8am
