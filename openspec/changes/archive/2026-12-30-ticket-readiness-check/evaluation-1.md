## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed commit `0b4760fb52e3c84f466a8bc605a268ae9036efbf` against base `58fd92b`.

### Phase 1: Spec Review — FAIL
Issues:
- A part runs on into a following paragraph, so `Decide: none` can be reported as open and `Check: none` can pass (change request 1).

Otherwise: the acceptance criteria are addressed, the tasks match the diff, there is no scope creep, `CONSTRAINTS` is empty, `lib/queue/state.js` is unchanged, and the tracked `ticket-lookup.cjs` copy carries the same export change as core (it differs from core only by one added line at the top).

### Phase 2: Code Review — FAIL
Gate: `run-gate.sh CON-336 test` answered `REUSED` for this commit. The stored log shows `npm test`, 203 of 203 files passed, exit status 0.

Offline run of `checkTicket` over 100 open tickets, 35 of them in or near the new format:
- No line-number or migration-number reason and no warning on any new-format ticket. The four number reasons on old-format tickets match the written rule.
- The missing-part reasons hold on every flagged ticket and name the exact part to add.
- One open-decision reason, on CON-326, is false: the ticket says `**Decide:** none`, and the reason is `**Decide:** is open: "none **Owner decisions (...` (the ticket is also correctly reported as lacking `Surfaces`).

Read of the diff: `queue next` claims a linear or github ticket only after a `ready` answer; an unread ticket ends in exit 1 and is never worded as nothing ready; the key is replaced in reasons and errors. No other issue found.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests
1. `lib/ticket/check.js:133-159` (`readParts`): a part ends only at a part, a heading, a collapsible block or an after-parts line, so any later paragraph becomes part of its text. Reproduced on the invented `GOOD` fixture:
   - `**Decide:** none`, blank line, `**Ruled (2026-01-02):** export as CSV.` gives `**Decide:** is open: "none **Ruled (2026-01-02):** export as CSV."`.
   - `**Check:** none`, blank line, `**Note:** later.` gives no reason at all, although the spec says a ticket with a `Check` part is `not-ready` unless it has text other than `none`. An empty `**Check:**` followed by such a paragraph passes too. `Check` is the last part in the definition's order, so this is where trailing text lands.

   Make a paragraph that follows a blank line and starts with a bold label (`**Something:**`, not a part name) end the current part. Add tests for both cases above in `test/ticket-check.test.js`, keeping `**Decide:**` followed by a list of questions reported as open, and record the rule in design D3 and `docs/ticket-check.md`.

### Non-blocking Suggestions
- GitHub `Blocked by: none` is reported not ready. This matches the spec's wording (the line names no issue) and the reason says to remove the line, but the ticket has no open blocker, so accepting `none` there would be a cheap way to avoid a false alarm. It needs a matching spec sentence.
- On a project with a follow-up policy, a tracker that cannot be reached is still recorded by the older dispatch check as a refusal, so `next` exits 3 before the readiness check runs. This behaviour predates the change.
