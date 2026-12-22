## Skeptic Report -- design gate (round 2, skeptic-design-2.md)

Reviewed at HEAD fab74ba271119ae53f4ccb463b23cf76b997a7cb (planning artifacts untracked).

### What I verified (with evidence)
- Read ticket.md, proposal.md, design.md, tasks.md, specs/escalation-bubble-up/spec.md, skeptic-design-1.md, workflow-state.md.
- `openspec validate fix-flaky-escalation-wait-tests --strict`: "is valid".
- Round 1 change request is addressed. D2 now moves the stale file aside inside `append_raise`, immediately before the append. `core/scripts/emit-event.sh` confirms every raise path reaches `append_raise`: the direct call and truncated-context call in `write_escalation_raised`, and both `write_line escalation.raised` fallbacks (`write_line` routes that kind to `append_raise`). The persist step and the truncation binary search all run before it. The Risks bullet now states the residual mv-to-append window without the two false claims. The spec says "immediately before", with a scenario for an answer written during raise construction, covered by task 2.3.
- Round 1 notes are addressed: restore on append failure (D2, spec), kill-window anchors with coverage counts (D2), and D3 now proves the poll through a `sleep` marker instead of relying on a larger budget.
- Race 1 by reading: `CALL_DEADLINE` uses whole seconds and is compared before the first `try_resolve`, so D1 is at the right layer. Existing `--wait-only` callers in test/scripts pass budgets of 1 or more; none depends on a zero-poll return.
- Race 2 by reading: the append precedes `discard_stale_answer`'s `rm`, and `test/scripts/emit-event.test.sh` writes `answer.json` as soon as `events.jsonl` exists.
- AC coverage: condition-based waits (D3, D4, tasks 3.2/3.3), mutation proof (D5, 3.4), repeated and `taskset -c 0` runs (4.1); the consecutive green CI runs on main are post-merge.
- No test suite or probe run here (design gate; probes are task 1.1).

### Verdict: CONFIRM

### Non-blocking notes
- Kill between the move-aside and the `answer_discarded` write: `on_kill` runs inside `append_raise` (and `close_unanswered` exits), so the record written after it is skipped. Today the stale file stays at `answer.json` and the next raise records it; after D2 it would sit at the aside path unrecorded. The executor should either record or restore it on that exit path (and on the `before`-phase `exit 1`), and say which.
- Give the aside path a per-process name (as `.answer-snap.$$` does), so two raises on one ticket cannot overwrite each other's file. Restore on append failure should not clobber a newer `answer.json`.
- D1 makes the loop test-after: keep the sleep-only-after-a-poll order, since D3's marker depends on it in the frozen script and the kill-window suite's `A_SLEEP` anchor assumes the shape of the `--await` loop (which D1 does not touch).
