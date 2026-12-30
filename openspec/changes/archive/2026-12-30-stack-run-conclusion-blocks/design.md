## Context

`dropSuperseded(entries, answer, head)` in `core/scripts/lib/ci-rollup.cjs` runs only for stack PRs (`judge` with `opts.runs`, set by `check-stack-readiness.sh` through `ci_gate_wait ... superseded`). After filtering the check entries it walks the listed runs: a run that is not completed is added as a running entry; a completed run with no check that ran (`!seen[r.id]`), whose conclusion is not success, skipped or neutral, is added with its conclusion, unless it is superseded, cancelled and had one attempt. A run with a check that ran is never added, whatever its conclusion. That is the bug.

"Newer" means a higher run id with the same workflow id, event and head (CON-323, CON-358). CON-358's rule for check entries (an older failed, cancelled or running check is left out only when the same check ran again, for a one-attempt run) does not change.

## Goals / Non-Goals

Goals: a bad end of a run is never passed over without proof that its work was redone; nothing refused today is accepted.

Non-Goals: the single-PR path; turning stacks on; reading a run's jobs; changing CI in any repository; naming the run in the refusal beyond the workflow name used today.

## Decisions

**D1. A bad end.** A completed run ended badly when its conclusion, compared without case, is not `success`, `skipped` or `neutral`. Every documented value and the unreadable ones:

| conclusion | blocks | a newer run can clear it |
|---|---|---|
| `success` | no | (it is the only one that can clear) |
| `skipped`, `neutral` | no (as today) | never clears another run |
| `failure`, `timed_out` | yes | yes, if the run had a check that ran (D3); with none it stays, as CON-358 decided |
| `cancelled` | yes | yes (D3), also with no check |
| `startup_failure`, `action_required`, `stale` | yes | no |
| missing, empty or any other value | yes | no |

A value that `classify` would read as still running (a non-string, or a word such as `pending`) is added as `UNREADABLE`, so it refuses rather than waits. In the same way, a run that is not completed is added as running also when its `status` is a word `classify` would read as a result.

**D2. Shown already.** If an entry of the run that is kept in the list is itself failed, cancelled or running, the list already cannot pass, and nothing is added. This keeps today's verdicts and messages for every run whose bad end is visible. So the addition only happens when the bad end is invisible: the run's kept entries are all successful, skipped or neutral, or it has none.

**D3. "Really ran and passed".** A newer run clears a one-attempt run's bad end only when all of these hold:
1. it is completed with conclusion `success`;
2. it has at least one successful check;
3. it ran again every check that ran in the older run, in CON-358's sense: for each name with an entry that was not skipped or neutral, the newer run has at least as many entries of that name as the older run had, none skipped or neutral. A check without a name that ran can never be matched, so such a run is never cleared.

For a run cancelled before any check ran, 3 is empty. This is the everyday case of a cancelled run replaced by a full green run: the newer run has all the names, so the stack is not held. Rejected: conclusion `success` alone. A light run (test jobs skipped) would then clear a full run whose hidden job failed, though none of that work was redone.

**D4. Waiting.** While a newer run of the same workflow, head and event is not completed, the bad end of a one-attempt run that could be cleared (D1) is not added. That run is itself in the list as a running check, so the verdict cannot be PASS, and linking does not turn a wait into a refusal. It is judged again on the next poll.

**D5. Re-run attempts.** A run with `run_attempt` > 1 may have ended after a run with a higher id, so no other run clears or defers its bad end. Re-running it until it succeeds changes its conclusion, which is the way out.

**D6. Other workflows and events.** Every listed run of the head counts, whatever its workflow or event, and only a run of the same workflow and event can clear it. This matches the check list, where a failed check of any workflow refuses whether or not it is required, on both merge paths. Rejected: judging only the workflows that hold required checks; nothing maps a required name to a workflow, and it would pass over a failure.

**D7. No newly accepted answer.** For a run with no check that ran, the only thing left out that was added before is a one-attempt cancelled run with a newer run still going (D4), where the verdict stays short of PASS. For a run with a check that ran, nothing was added before. Check entries are filtered exactly as before. So no answer that was refused can pass.

## Risks / Trade-offs

- [A stack is refused more often: a run that ended badly, and a newer green run that skips or renames a job that ran in it] -> re-run the named workflow run in GitHub until it succeeds, or rebuild the stack on a new head.
- [A newer green run of D3 clears a failure of a job that never reported a check in the older run, although the newer run may not have that job] -> not visible without reading jobs; the ticket accepts a newer passing run.
- [The refusal names the workflow, not the run id] -> same as today; GitHub's page for the head lists the runs.
