## Evaluation Report — EVAL_CYCLES=1 (evaluation-2.md)

Reviewed commit `c8b2df42bb9ba6c4cd987f74cec34caf362b756a` against base `58fd92b`; the diff since `0b4760f` was read in full.

### Phase 1: Spec Review — PASS
Issues: none. Change request 1 of evaluation-1 is addressed. The narrowing (`Why` and `Done when` do not end at a labelled paragraph while they hold nothing yet) is recorded in design D3 and `docs/ticket-check.md` and is tested. The `Blocked by: none` rule is in the spec, design D5 and the docs. The new `queue next` order matches design D7 and the docs. `CONSTRAINTS` is empty and `lib/queue/state.js` is unchanged.

### Phase 2: Code Review — PASS
Gate: `run-gate.sh CON-336 test` answered `REUSED` for this commit. The stored log shows `npm test`, 203 of 203 files passed, exit status 0.

- Offline run of `checkTicket` over the same 100 open tickets: CON-326 now reports only the missing `Surfaces`. No open-decision, line-number or migration-number reason and no warning on any new-format ticket. The other missing-part reasons and the four number reasons on old-format tickets are unchanged.
- Repeated reproductions: `Decide: none` followed by a labelled paragraph is ready, `Check: none` followed by one is reported, `Blocked by: none` is accepted.
- `queue next` on a policy project: an unread ticket is not claimed, is not recorded as refused and gives exit 1; for a ticket that was read, the dispatch refusal is recorded ahead of a not-ready one.

Issues: none blocking.

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions
- An unlabelled paragraph after `**Decide:** none` is still read as part of `Decide` and reported as open. This agrees with the rule that the whole text is `none`, and the reason quotes the extra text.
- `**Check:**`, `**Decide:**` or `**Surfaces:**` left empty, with the text under its own bold label in the next paragraph, is reported as missing or empty. The result is a visible reason, never a pass.
