# Ticket format

Status: draft for review, 2026-12-28.

## Why

82 helio tickets (81 distinct) were read in five samples: milestone items, follow-ups, epic children, bugs, maintenance.

- **The goal is usually clear.** 68 of 82 state it well enough for a stranger. A rewrite is not needed.
- **The template is followed unevenly.** Milestone items (13 of 16) and follow-ups (13 of 18) mostly use Context / What /
  Acceptance criteria. Epic children (2 of 16), bugs (1) and maintenance (3) do not. No failure was traced to that.
- **57 of 82 carry facts that expire:** line numbers, counts, "main at V59".
- **37 of 82 leave a fork or hedge open.** The run finds it later, in a design round or an escalation.
- **73 of 82 say how to build it.** One prescription was unsafe: HEL-564 told the agent to reuse credentials that would
  have let any user read Helio's buckets.
- **Rulings live in comments** while the body still says the old thing. Scope changed that way on 6 of 16 epic children.

## The format

```markdown
Deleting a panel drops only that panel's unsaved edits.

**Why:** Today it drops every unsaved edit on the dashboard. Reproduced on main at a2d8fd8.

**Done when**
- Deleting panel A keeps the unsaved title of panel B. (fails today)
- Undo restores A with its own edits.

**Must not**
- Change how Save works.

**Decide:** none
**Surfaces:** none

>>> Agent notes (as of a2d8fd8, may be stale)
Likely in the draft reducer. Not a requirement.
>>>
```

| Part | Rule |
| ---- | ---- |
| First line | One sentence: what is true afterwards. No heading |
| Why | The reason. For a bug, what happens now, marked `reproduced`, `measured`, `read from code` or `reported` |
| Done when | Results someone can observe. At least one, and for a bug one that fails today. Never a code instruction |
| Must not | Invariants and what is out of scope. Security limits go here. Optional |
| Decide | An open question and who settles it, or `none` |
| Surfaces | Risk surfaces from the delivery profiles, or `none` |
| Check | Mechanical work only: the command that proves nothing changed |
| Agent notes | Files, approach, line numbers, counts. Never binding |

Blockers and origins are Linear relations and labels, not prose. Follow-ups keep `origin_kind` and `origin_ticket`, which
reports read.

## Rules

1. **The body is always current.** A ruling that changes scope edits the body. The comment records why.
2. **`Decide` must be `none` before pickup.** Otherwise the driver asks the owner first, in one form for the batch.
3. **One outcome per ticket.** Three unrelated tidy-ups are three lines in a standing job, not a ticket.
4. **The approach is a suggestion.** A plan may differ from the notes without an escalation. It may not differ from
   `Done when` or `Must not`.

`concertino ticket check <ID>` enforces what a script can: the parts exist, `Decide` is `none`, no blocker is open,
mechanical work has a check, and nothing outside the notes looks like a line or migration number. The driver runs it
before dispatch. It reads Linear by API key, as the follow-up policy script does, so a renamed MCP tool cannot break it.

## Where it lives

The definition moves from helio's `linear-create-ticket.md` into concertino core, and `sync` renders it. Helio keeps only
its placement and project rules. The orchestrator's follow-up filing and section 17 of the fleet-driver skill point to it
rather than restating it. Helio's file also names Linear tools that no longer exist (CON-324).

Kept from today: duplicate check, zero questions for a clear ticket, epic breakdown confirmed by the owner, origin rules,
priority rules, read-back after filing. Dropped: the two-criteria minimum, which had no visible effect on cost.

## Existing tickets

No mass rewrite. A ticket is brought to the format when it is picked up, by the driver, keeping its meaning. If that
needs a decision, it goes in `Decide`. Two groups need the owner:

- **Six open v0.10 tickets were sampled and none could start cleanly.** Four still describe the removed DataType model.
  The rest of the 36 open Alerts and Sharing tickets should be checked before that milestone starts.
- **201 parked follow-ups.** Of six sampled, one was clearly worth a ticket as written.

## Approaches considered

| Approach | Trade-off |
| -------- | --------- |
| **Outcome-first with a readiness check (picked)** | Matches what good tickets already do. One more command |
| Enforce today's template | Headings that agents skip without harm |
| Free text | Works for goals, but forks and stale facts stay hidden |
| Structured fields in Linear | Queryable, but custom fields vary by plan and split the text |

## Done when

- The next 20 helio tickets pass `ticket check` at pickup.
- For those 20: escalations about ambiguous scope and round-one design refusals, against the previous 100.

The samples were small and only partly blind, because delivery comments came back with the ticket text. Treat the counts
as direction, not precision.
