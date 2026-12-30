## Evaluation Report — EVAL_CYCLES=1 (evaluation-6.md)

Reviewed commit: 7cf383fd1440f4657ab35d8daaa56190f4ed4875 (merge of bb875f7 and bea1a67), base bea1a67eb243f92da69e8e5287656ecd0d8ebaa8 (resolved live).

Gate run by the evaluator: `nice -n 19 taskset -c 0,1 npm test` in the worktree, exit 0 (5062 tests, 5062 pass, 0 fail).

### Phase 1: Spec Review — FAIL

Issues:
- The merge brings in PR stacks (CON-323), and the token metric does not know about them. It counts a stack run as a merged ticket, and it can report a stacked ticket as complete while that ticket's final review is left out of every average. See change request 1.
- `stack.sh`, `lib/stack.cjs` and `check-merge-readiness.sh` are identical to main.

### Phase 2: Code Review — PASS

Issues: none in the merge resolution.

- Comparing 7cf383f with `git merge-tree` of its parents, the only code differences are the two conflicts: one import line in `lib/cli/claude-settings.js` and one export line in `lib/config.js`. Both keep `STACK_SCRIPT_RULE` and `usageTrackingOn`.
- The other two differences are in the archived `changed-files.md` and `workflow-state.md`.
- In the merged `claude-settings.js`, the stack merge rule and the usage hooks are applied by separate functions, and `withDefaults` carries both `agentMerge.stacks` and `costTracking.tokens`.

### Phase 3: UI Review — N/A

No UI review is configured for this project.

### Overall: FAIL

### Change Requests

1. `lib/token-metrics.js`, `ticketEntry` (line 60) and `computeTokenMetrics` (line 131): handle stack runs.

   What main now does: a member ticket is offered instead of running its own final gate. The stack's evaluator and skeptic run once, under `TICKET_ID=STACK-<n>` (`core/roles/orchestrator.md`, "Stack delivery"). `cleanup.sh --phase4` then writes `run.end status=delivered` for each landed member and for `STACK-<n>` itself, including a stack that was closed without landing.

   Reproduced with `computeTokenMetrics` on events of that shape (two members with 400 output tokens each, and a stack run with 15000 across orchestrator, evaluator and skeptic):

   ```
   merged 3, complete 2, unknown 1, average output 400
   CON-1: complete
   CON-2: complete
   STACK-1: unknown (no record for executor)
   ```

   So `STACK-1`, which is not a ticket, is counted and listed as a merged ticket, and none of the stack's review usage reaches any average. Stacked tickets would look cheaper than tickets delivered one by one. That breaks "a run ... with a partial record, shows as unknown and never lowers an average", and it distorts the before-and-after comparison.

   This was not tried with a real stack run. If the stack's orchestrator ends up unattributed, its trace may make the members unknown, which is safe but not dependable.

   Required:
   - Recognise a stack run by its `run.start` `stack=<members>` field together with the `STACK-<n>` id, the rule in `core/scripts/lib/stack-run.sh`. Never count it in `merged`, `complete`, `unknown` or the ticket list.
   - Do not report a landed member as complete without its share of the stack's usage. Either give the stack's usage to the landed members by a stated rule, or mark those members unknown with a reason that names the stack. Do not hide the stack's usage silently; say in the report and the docs what happened to it. A stack that was closed without landing needs a stated treatment too.
   - Add a test in `test/token-metrics.test.js` with the event shape above, for a landed stack and a closed one.
   - State the rule in the design (the archived change and the live `token-metrics` spec, whichever this repo treats as current) and in `docs/config-reference.md`.

### Non-blocking Suggestions

- The suggestions from evaluation-4 are unchanged.
