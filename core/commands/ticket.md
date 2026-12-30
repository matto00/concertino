File one or more tickets. Input: the free-form description given with `/concertino-ticket`; without one, ask what to file. A follow-up from a run starts at "Follow-ups from a run".

## Format

The parts in this order, under these exact names:

| Part | Rule |
| ---- | ---- |
| First line | One sentence, no heading: what is true afterwards. |
| `**Why:**` | The reason. For a bug, what happens now, marked `reproduced`, `measured`, `read from code` or `reported`. |
| `**Done when**` | A list of observable results, at least one; for a bug, one that fails today. Never a code instruction. |
| `**Must not**` | A list: invariants, security limits, what is out of scope. Optional. |
| `**Decide:**` | The open question and who settles it, or `none`. |
| `**Surfaces:**` | `auth and permissions`, `untrusted input`, `secrets`, `migrations`, `data deletion`, `breaking or externally used contracts`, `CI and merge rules`, or `none`. |
| `**Check:**` | Mechanical work only: the command that proves nothing changed. |
| Agent notes | Files, approach, line numbers, counts, in a block titled `Agent notes (as of <sha>, may be stale)`. Never binding. |

Mechanical work carries `**Check:**`; the label `mechanical`, if any, marks it for `concertino ticket check`.

## Rules

1. The body is always current. A ruling that changes scope edits the body; a comment records why.
2. `Decide` is `none` before pickup.
3. One outcome per ticket.
4. The approach is a suggestion: a plan may differ from the notes, never from `Done when` or `Must not`.
5. Facts that go stale (line numbers, counts, versions) stay in the notes.

## Examples

Feature:

```markdown
A saved search can be shared with a teammate by link.

**Why:** Teammates rebuild the same filters by hand. Reported by two users.

**Done when**
- The link opens with the sender's filters and sort order.
- A reader without access to an item does not see it in the results.

**Must not**
- Change who can see an item.

**Decide:** none
**Surfaces:** auth and permissions

{{notes:3f2a1c9|The search state is already in the URL. Not a requirement.}}
```

Bug:

```markdown
An invoice that mixes tax rates shows the right total.

**Why:** The first line's rate is applied to every line. `reproduced` at 9b0e4d2.

**Done when**
- Lines of 100 at 10% and 100 at 20% total 230. (fails today)

**Decide:** none
**Surfaces:** none
```

Mechanical work:

```markdown
Date formatting lives in one module.

**Why:** Four copies have drifted apart.

**Done when**
- No other file defines a date format.

**Must not**
- Change any rendered date.

**Decide:** none
**Surfaces:** none
**Check:** the date snapshot tests pass with no snapshot changed.
```

## Filing

1. **Scope.** Several independent deliverables make an epic. Show the breakdown (a title and one line each) and create nothing until the owner confirms.
2. **Duplicates.** {{ticket:search}} If one looks like it, ask whether to file anyway (add `Related: <link>`) or stop.
3. **Questions.** A clear ticket: none. Otherwise at most three in all, only where the answer changes scope, `Done when` or priority, or where the description reads like a spinoff and names no ticket. A choice left open goes in `Decide`.
4. **Origin.** Do not ask when it is clear.
   - **Original work:** no origin lines, no origin label.
   - **Follow-up:** found while working ticket X (required), and X's `Done when` can be met without it.
   - **Scope addition:** X cannot be delivered without it, or the owner adds it to an epic. {{ticket:scope}} Give it the project's scope-addition label, if it has one; invent none.

   A follow-up carries `origin_kind: followup` and `origin_ticket: <ID of X>`, {{ticket:originPlace}} {{ticket:label}} Legal `origin_kind` values are those `scripts/concertino/emit-event.sh` enforces; invent none.
5. **Priority.**
   - From a person's description, by its wording: "broken", "can't use", "critical", "blocking", "urgent" mean Urgent; "should", "need to", "important" High; "would be nice", "improve", "enhance" Medium; "someday", "low priority", "minor" Low; unclear, Medium.
   - A follow-up from a run, by the effect of the finding if nobody does it, never by the suggestion's wording, with no Medium default. Urgent or High: data loss, a security hole, or use broken or blocked. Medium: a real defect or risk someone will hit. Low or none: polish, cleanup, a nice-to-have, a minor finding.

   {{ticket:priority}}
6. **Create.** The title is at most 80 characters and names the outcome; it does not replace the first line. {{ticket:create}}
7. **Read back** every filed ticket: a label that does not exist may be dropped silently. {{ticket:readback}} Then report each identifier or link, and what you inferred.
{{ticket:policy}}
## Follow-ups from a run

An orchestrator or driver files one with no input argument, no questions and no epic confirmation: the `standalone` answer, or the driver's own decision, is the confirmation. X is the ticket being worked. Write the suggestion in the format above, then follow steps 2 and 4 to 7; never stop to ask: name a likely duplicate in your summary.{{ticket:followPolicy}} If X cannot be delivered without it, it is a scope addition instead. Place the ticket by the project's documented follow-up placement policy (such as a "Follow-ups" section in `CONTRIBUTING.md`) and say which rung applied; with none documented, leave the project unset.

## This project's ticket rules

Read each before filing; they add to the above.

{{block:docsTicket}}
