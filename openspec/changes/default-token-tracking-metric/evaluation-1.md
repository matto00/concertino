## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed commit: dd3b6493efdd7936fd326021ca684d3ea8314647 against base ca96e61cb2712f535452b5f33be8de5ba5c6bcb3.

Gate run by the evaluator: `nice -n 19 taskset -c 0,1 npm test` in the worktree, exit 0.

### Phase 1: Spec Review — FAIL

Issues:
- Regression in existing METRICS behaviour: the new token rows push the "recent escalations" list (spec `fleet-metrics-escalation-history`) off the expanded panel at ordinary heights. See change request 1.
- The other acceptance criteria are addressed: fresh `init` wiring, dollar opt-in, per-role and per-speed figures, `migrate`, and `docs/config-reference.md`. `stack.sh`, `lib/stack.cjs` and `check-merge-readiness.sh` are unchanged.
- The energy estimate is left out; the PR body still has to say so (coordinator context).

### Phase 2: Code Review — FAIL

Issues:
- `lib/cli/completion.js:52`: the zsh completion for `report` lost a separating space (change request 2).

### Phase 3: UI Review — N/A

No UI review is configured for this project.

### Overall: FAIL

### Change Requests

1. `lib/ui/screens/fleet/metrics.js:524-527` (`breakdownLines ... .concat(tokenLines(m.tokens, cols))`): the token rows go into `fixedLines`, ahead of the escalation list, with no height limit. The grid's `layout.box` silently drops whatever exceeds `contentRows`. Measured with two complete tickets, two escalations, `cols=100`, `focused: true`, comparing the output with and without the token rows:

   | contentRows | escalation list before | escalation list after | lines returned after |
   | --- | --- | --- | --- |
   | 11 | visible | gone | 15 (token rows clipped too) |
   | 14 | visible | gone | 17 (clipped) |
   | 18 | visible | visible | 18 |
   | 24 | visible | visible | 20 |

   With more roles and speeds the threshold is higher. In `focus === 'metrics'` mode the user can then move through and open escalation entries they cannot see.

   Required: the token rows must never take the escalation list's space, and must never make the column longer than `contentRows`. For example, compute the list's reservation first (header plus at least a few rows) and add only the token rows that fit in what remains (the overall `tokens/ticket` row first), or place them after the list in leftover space. Add a test at `contentRows` 11 and 14, with at least one escalation and complete token records, that asserts `recent escalations` and an entry are present and `lines.length <= contentRows`. The test at `test/token-metrics.test.js` "METRICS shows the rows in the expanded tier only" uses `contentRows: 30` and 5 only, so it cannot catch this.

2. `lib/cli/completion.js:52`: the `report` entry is now `'":report:(followup-survival parked tokens)""--out=...'`. In zsh, `"a""b"` is one word, so `concertino completion zsh` emits a single merged `_arguments` spec (confirmed in the generated output, line 19). The `tokens` list and `--out` completion for `report` are both broken. Restore the space between `"` and `"--out`, and add an assertion on the generated zsh line.

### Non-blocking Suggestions

- `core/scripts/lib/usage.cjs:18-19` (`LOCK_STALE_MS = 30000`): one locked section can run several emits of up to 20 s each, so a slow holder with more than one model could be taken over and its messages counted twice. Refreshing the lock directory's mtime between emits would close this.
