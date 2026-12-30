## Context

`dropSuperseded(entries, answer, head)` in `core/scripts/lib/ci-rollup.cjs` is called only for stack PRs (`judge` with `opts.runs`). Today a run is superseded when a higher-id run with the same workflow id and event (and head) has any entry that is not skipped or neutral, and then all its entries are left out.

Recorded `gh pr view --json statusCheckRollup` output (this repository, and the CON-323 probe repository): a check run carries `__typename`, `name`, `workflowName`, `status`, `conclusion`, `startedAt`, `completedAt`, `detailsUrl` (`.../actions/runs/<run id>/job/<job id>`). A commit status carries `context` and `state` and no `detailsUrl`. The recorded `runs-*.json` files (in `.concertino/scratch/CON-323/gh-shapes/` of the main checkout) are projected and lack `run_attempt`. A live `actions/runs?head_sha=` answer of this repository (read at the design gate) gives per run `id`, `workflow_id`, `event`, `status`, `conclusion`, `head_sha` and a numeric `run_attempt`.

## Goals / Non-Goals

Goals: hide an older non-success only on proof that it was re-done; never accept anything that is refused today.

Non-Goals: the single-PR path; turning stacks on; ordering by timestamps; changing CI in any repo.

## Decisions

**D1. Hiding depends on what is hidden.** "Superseded run" keeps its meaning. From a superseded run, `success` and `neutral` entries are left out as before: keeping an old success would let it cover a newer light run. `failed`, `cancelled` and `running` entries are left out only when the same check ran again (D2). The new kept list is therefore the old one plus some non-success entries, so no answer that was refused can now pass.

**D2. "The same check ran again"** means: a run with a higher id, the same workflow id, event and head, holds entries whose `name` equals the older entry's `name`; none of those is skipped or neutral; and there are at least as many of them as the older run has entries of that name (of any result). `name` must be a non-empty string. An entry without one is never hidden and never hides. An entry with no run id, or of a run that is not listed, is never hidden (as before). Two jobs of one name in a run cannot be told apart, so one newer job of that name does not clear two. A newer cancelled or running entry does count as having run, because it stays in the list itself or is hidden only by a still newer real run of that name, so it cannot lead to a pass.

**D3. Re-run attempts.** A run with `run_attempt` > 1 may have executed after a run with a higher id, so its failed, cancelled and running entries are never hidden. A missing or non-numeric `run_attempt` is an unreadable answer and refuses. The way out for a user is to re-run the failed job until it passes; that does not always clear a refusal (see Risks).

**D4. Cancelled older runs get no exception.** The same rule applies to them. Reason: a cancelled run can hold a real failure from before the cancel, and a cancelled job gave no result at all. Linking a stack re-runs the same job names (recorded probe PRs 12 and 15), so the normal case is still hidden. Cost: a check cancelled in an old run and only skipped by the newer one blocks the stack with "cancelled before a result" until it is re-run. Alternative rejected: hide everything of a cancelled run, which is the bug again for a run cancelled after a failure.

**D5. A run still in progress.** Any run that is not `completed` is added as a running check of its own, superseded or not: it may still report a check that the newer run did not.

**D6. A run that ended badly with no check of its own** (nothing but skipped or neutral entries, or none) is added as a check, as before, when not superseded. When superseded it is left out only if its conclusion is `cancelled` and it has one attempt: linking cancels pending runs before any job starts, and such a run judged nothing. A `failure`, `startup_failure`, `timed_out` or unreadable end has no check that could be seen to run again, so it stays.

## Risks / Trade-offs

- [A stack is refused more often: a renamed or conditional job, or a startup failure on the head] -> re-run that job or run in GitHub, or rebuild the stack on a new head; the refusal names the check. A re-run is not always enough: the success of a re-run older run is still left out, so a required check that the newer run skipped is then "not reported yet" until a new head, or a newer run that really runs it.
- [A job that failed in an old run and is left out of the newer run entirely blocks] -> intended.
- [Order of runs is taken from run ids] -> re-run attempts, the known way for a lower id to run later, are covered by D3.
