## Evaluation Report — EVAL_CYCLES=2 (evaluation-7.md)

Reviewed commit: 7fa2ab37b38fec23e8a6f64d62f956c1fb18c7f1 (one commit since 7cf383f), base bea1a67eb243f92da69e8e5287656ecd0d8ebaa8 (resolved live).

Gate run by the evaluator: `nice -n 19 taskset -c 0,1 npm test` in the worktree, exit 0 (5068 tests, 5068 pass, 0 fail).

### Phase 1: Spec Review — PASS

Issues: none.

- The change request in evaluation-6 is addressed in the ruled form. A `STACK-<n>` run whose `run.start` names members is set apart before anything is counted, and `report tokens` shows its usage on its own line. A landed member is unknown, naming the stack. Nothing is shared among members.
- A member that was offered and has no recorded landing is unknown unless its own final gate passed after the last offer. I checked that the fields this relies on are written: `stack.offer` and `stack.landed` carry the member's ticket, and a skeptic verdict requires `gate=`.
- Tests cover a landed stack, a closed stack, and a ticket that left a stack. D9, the live `token-metrics` spec and `docs/config-reference.md` state the rule.
- `stack.sh`, `lib/stack.cjs`, the other stack scripts and `check-merge-readiness.sh` are unchanged against the base.
- The energy estimate is left out; the PR body still has to say so.

### Phase 2: Code Review — PASS

Issues: none.

- The dashboard uses the same `computeTokenMetrics`, and the reducer keeps every event on the run, so METRICS applies the same rule as the report.
- A stack's orchestrator is booked to the first stack it names only when its prompt has the `STACK` input; `STACK_HOLD` does not match that pattern.
- The rendered `scripts/concertino/lib/usage.cjs` differs from the core copy only by its sync header.

Not verified: no real stack run was made. The tests use events built from what the writers pass to `emit-event.sh`.

### Phase 3: UI Review — N/A

No UI review is configured for this project.

### Overall: PASS

### Non-blocking Suggestions

- `origin/main` has since moved to 09e5ee7 (CON-354), which this head does not contain. `git merge-tree` reports no conflict.
- The METRICS panel shows stacked tickets as unknown but has no line for stack usage; `docs/dashboard.md` could point to `report tokens` for it.
- The suggestions from evaluation-4 are unchanged.
