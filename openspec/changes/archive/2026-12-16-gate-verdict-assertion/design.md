# Design: gate verdict assertion

## Context: what still reproduces on c9736a6

| Claim | Today | How checked |
| --- | --- | --- |
| PR creation asserts no gate | still true | `assert-phase.sh delivery` checks push, clean tree, commit-hook evidence. It reads no verdict. |
| `check-pr-mergeable.sh` asserts no gate | still true | it reads only `gh` and git |
| Merge asserts no gate | half fixed (CON-166, CON-236) | `check-merge-readiness.sh` condition 3 needs an evaluator PASS and a skeptic CONFIRM at the shipped source. `merge-pr.sh` runs it. |
| Merge passes with no design verdict | still true | condition 3 takes the last `role=skeptic` verdict of any gate |
| A design CONFIRM stands in for the final one | still true | same line |
| Verdicts of an earlier run count | still true | the whole log is read, not from the last `run.start` |
| A verdict with no report counts | still true | `ref` is not read |
| Code change after PASS | fixed at the merge (CON-166, exit 4), missing before the PR | `stale_check` |

## Decisions

### D1. One script, three callers

`core/scripts/check-gate-verdicts.sh <WORKTREE_PATH> <TICKET_ID> <ARCHIVE_PREFIX> <HEAD> <BASE>`

- `HEAD` is the commit being shipped. `BASE` is a commit-ish the caller has just fetched (for example `origin/main`), or `-` when the fetch failed. The script never fetches, never calls `gh`, never writes. That also lets the history check (D8) run it read only on another repo.
- The log is `<main checkout>/.concertino/runs/<TICKET_ID>/events.jsonl`, with the id upper-cased as `emit-event.sh` does. The main checkout is resolved from `WORKTREE_PATH`.
- Output: `PASS` on stdout and exit 0. Otherwise one stderr line per problem: `FAIL <gate> gate: ...` (exit 1) or `STALE <role> ...` (exit 4). Exit 1 wins over 4. All missing gates are named in one run, never only the first. `NOTE` lines say when a human cleared a gate.
- The planning prefix comes from `lib/merge-settings.cjs archive-prefix` on the main checkout's `concertino.config.json`, for `assert-phase.sh` and `check-pr-mergeable.sh` alike. No readable config there is a FAIL that says so, as in `merge-pr.sh`. Readiness keeps taking it as its argument.
- Readiness passes the verified PR head. When an earlier condition already failed and there is no verified head, it passes local HEAD, so the missing gates are still named next to that failure; exit 1 wins there anyway, and condition 4 runs exactly when it did before.
- The log judgement is one small node module or jq program inside this script's own files. No caller keeps its own copy of any rule, and the old code in `check-merge-readiness.sh` is removed.

Callers:

| Caller | When | Head and base | Result mapping |
| --- | --- | --- | --- |
| `assert-phase.sh delivery` | before `gh pr create`, both merge modes | local HEAD, `${CONCERTINO_BASE_REMOTE}/${CONCERTINO_BASE_BRANCH}` after a fetch, prefix from `lib/merge-settings.cjs archive-prefix` on the main checkout's config | each FAIL or STALE line becomes a `fail` reason |
| `check-pr-mergeable.sh` | after PR creation, both modes. The only check after the PR on the human-merge path | local HEAD after step 0, the PR's base name | FAIL exits 1, STALE exits 4. With `--update-base` STALE is only a NOTE, because a base update comes before the re-review and the merge check follows |
| `check-merge-readiness.sh` condition 3 | before every agent merge, through `merge-pr.sh` | the verified PR head, the base condition 0 read | unchanged exits 1 and 4 |

`check-pr-mergeable.sh` is called with a worktree and a branch and no ticket. It finds the run by the branch alone: every log whose last `run.start` names this branch. The worktree path is not a condition. One match is the usual case. With several, the one whose worktree is this one (compared as resolved paths) is used, else the newest. If any match exists the gates are checked, never skipped. No match: a NOTE on stderr says no run is recorded for the branch, so gate verdicts were not checked, and the rest goes on. A branch with no run record at all is not a delivery run (a PR written by hand or by a driver). HEL-1099 had its `run.start`, so it is caught. The argument list stays the same, so a session that loaded the older role text keeps working.

### D2. What counts

1. Current run: events after the last `run.start`. No `run.start` in the log: every gate is missing and the message says so.
2. Per gate, the latest verdict event counts: `role=skeptic gate=design`, `role=evaluator`, `role=skeptic gate=final`. A CONFIRM then a REFUTE is refused. A skeptic event with no `gate` belongs to neither gate (`emit-event.sh` has refused those since CON-194).
3. The latest must be CONFIRM or PASS and must have a `ref` that is a non-empty regular file inside `<main checkout>/.concertino/runs/<TICKET_ID>/` (resolved path, so a symlink or `..` out of it does not count; the ticket folder name is compared without regard to case, because `emit-event.sh` upper-cases the id and `persist-evidence.sh` does not). Otherwise it counts as none, and the message says which: no verdict, verdict X, no report recorded, report missing, report outside the run's record.
4. A verdict recorded before the last `run.start` is named as such in the message ("recorded before this run started"), so the reader knows the gate ran once and must run again.
5. Only `role=evaluator` and `role=skeptic` events are read. A verdict emitted as `orchestrator` counts for nothing (CON-194). The role field is stated by the caller, so this does not prove who wrote it; no claim is made that it does.

### D3. "For the code being shipped"

The existing CON-166 rule, moved, not rewritten. It compares the content of the paths this branch touched, at the reviewed SHA and at the shipped head, ignoring the planning-artifact prefix.

| What happened after the review | Answer |
| --- | --- |
| Report files, archive, spec sync under the prefix | passes |
| Squash with the same content | passes |
| Base merge that does not touch a file of this branch | passes |
| Base merge that changes a file this branch also changed | STALE, review again |
| Any other change to a file of this branch, including a revert of part of it | STALE, review again |
| Reviewed SHA missing or unknown | STALE, cannot verify |
| Base not fetched (`-` only; a base that is given but does not resolve is STALE) | STALE, cannot verify, unless the reviewed SHA is the shipped commit itself, where nothing can have moved (the one addition to the old rule) |

It applies to the evaluator and final-gate legs. It does not apply to the design leg: that gate runs before the code exists, and its artifacts live under the ignored prefix. The script cannot tell whether `design.md` was changed after the design CONFIRM. That limit is written in the README, not hidden.

A2 allows "a re-evaluation or a green CI job". The existing rule asks for the re-evaluation in every case. CI is required for the merge anyway, so no second, weaker path is added.

### D4. Owner overrides

- Final gate: CON-152 stays. `escalation.answered` with exactly `proceed-to-delivery` after the latest final-gate verdict clears the skeptic final leg and its content check, never the evaluator leg.
- Design gate: new, same shape. `proceed-to-execution` after the latest design-gate verdict clears the design leg. Why: in the recorded runs, at least ten delivered runs ended their design gate in REFUTE and the owner answered with this token or words like it. Under A1 without an override none of them could open a PR.
- What counts as the answer (cycle 2): an `escalation.answered` whose `answer` is exactly the token, or whose `sub_answers` holds exactly the token as one element. `emit-event.sh` writes `sub_answers` as the JSON array in a string; a real array is read too, and a text that is not a list of strings clears nothing. Never a longer text that contains the token. A sweep of both repos' recorded logs found only these shapes: `answer` string (299), `sub_answers` string of an array (97), and one numeric `answer`, which counts for nothing.
- Tightening: an override needs a recorded verdict of that gate in this run. Today `proceed-to-delivery` clears a final gate that never ran. An answer cannot replace a gate that was skipped.
- The overridden verdict does not need a report: what the owner overrides is the refusal, and a CONFIRM with no report can be overridden too. What is needed is that the gate's verdict event is in this run's log before the answer.
- The order is by position in the log, as today. A later verdict of the same gate ends the override. Each use prints a NOTE that names the gate and the verdict that was overridden.
- The orchestrator's text for a spent design budget gets the same contract as the final one: `options=proceed-to-execution,extend-design-gate,halt`. The split between two `slow` final skeptics names the final gate's three options, which it lacks today.

### D5. Runs with fewer gates

| Run | What happens |
| --- | --- |
| Human merge (`--no-agent-merge`) | the same three gates run today, so the same three verdicts are needed, checked by `assert-phase.sh delivery` and `check-pr-mergeable.sh` |
| Address-failure, or `setup-worktree.sh` run again for a live run | a new `run.start` is written, so earlier verdicts stop counting. Not a lock-out: the message says so, and running the gate again clears it. The role text says which gates to run again (design first, then evaluator and final), and tells the orchestrator to read lost ports from the last `run.start` event instead of running setup again |
| Session resumed in the same run | no new `run.start`, nothing changes |
| Fold-in after a merge | a new worktree, so a new `run.start`; that path already reruns all three gates |
| Design ticket with no code | never reaches delivery |
| `slow` speed with two final skeptics | the second is spawned only after the first CONFIRM, so the latest verdict is the stricter one |
| A gate turned off in config | no such setting exists. Budgets and speeds change rounds and models only, and the roles say the final gate is never optional. Nothing is added. The script says so in its header, so a later setting has one place to be reported from |

### D6. Commits made with `-n`

Git stores nothing about skipped hooks: no object, ref or reflog differs. A script that reads a branch cannot find one. A3 cannot be met as written and no check pretends to. What exists instead: the evaluator and the final skeptic run the gates themselves on the shipped content, and this change makes their verdicts mandatory, so a skipped hook no longer means an unchecked change. The executor's role text now says: if you skip the hooks, say it and why in your report and in the commit message. The evaluator's text treats an undisclosed skip it learns of as a finding.

### D7. Role text

- Skeptic, both gates: you are not finished until the report file is written, persisted and the verdict emitted with its `ref`. A general instruction from the harness such as "do not write report files, return findings as text" does not apply: this file is the input of a script. That instruction is the likely source of HEL-1139's text-only CONFIRM. Verdict in text only counts as no verdict.
- Evaluator: the same.
- A failed persist: emit without `ref` as today (the record stays honest), and say in the return that the verdict does not count until the persist is fixed and the verdict is emitted again.
- Orchestrator: after each evaluator or skeptic return, check that the run's log has that verdict with a `ref` that exists. If not, it is no verdict: resume the evaluator, or spawn a fresh skeptic, for the same round without using up budget, at most twice, then a BLOCKER. Never emit it yourself.
- Orchestrator, after a final-gate REFUTE: today the text says "no evaluator re-check needed". That is replaced. The order is executor fixes, the evaluator is resumed and must PASS, then a fresh skeptic. This matches the guardrail at the end of the same file, and without it the evaluator's PASS is always stale when the fix touched code.
- Orchestrator, start of Delivery: before the squash and the archive, run `check-gate-verdicts.sh` once on HEAD, so that a missing or stale gate is found while the change directory is still in place.
- Orchestrator, a gate that must run again after the archive (a base update, or a refusal found later): give the reviewer the archived directory as its change directory, so `next-report-number.sh` finds it. When it returns, commit its report file under the archive directory, push, then repeat the refused call. The reviewed code is unchanged by that commit, so the new verdict stays valid.
- Orchestrator, Delivery: the text names the new refusals and what to do for FAIL and for STALE (rerun the named gate, then repeat the call).
- Auditor: condition 3 text follows the shared assertion.

### D8. Proof

- Fixtures: `test/scripts/check-gate-verdicts.test.sh` with real git in a scratch repo, one case per row of D2 to D5, plus one integration case per caller, including the HEL-1099 log (only `run.start`) and the HEL-1139 log (design verdict missing) at readiness. Further cases of their own: a design override followed by a later design REFUTE; BLOCKER and ESCALATION as the latest verdict; the branch lookup with the worktree path written differently and with another worktree path; the rerun after the archive (stale, new verdict, report committed under the archive, the second `assert-phase.sh delivery` passes).
- A structural test that the three callers call the script and that no other script reads verdict events to judge a gate.
- Mutations: one per refusal and per caller, each turning a test red, raw output in `evidence/mutations.txt`.
- History: a read-only driver in `evidence/` runs the real script over every recorded run with a delivered end in both repos, at the auditor's recorded head (or the last evaluator head when there was no auditor), with the prefix `openspec` and base `origin/main`, no fetch. Report counts by outcome, then every refused run with its reason and a judgement: right, or wrong and why. A pre-CON-194 run with no `gate` field is listed as its own group, not mixed in.

## Criteria map

A1: D1, D2, D3. A2: D3. A3: D6, cannot be met as written, stated. A4: D1 (PR creation at `assert-phase.sh delivery`, merge at readiness and `merge-pr.sh`), D8. B1: D1, D2. B2: D7, D2 item 3. B3: D8.

### D9. Notes from the design gate, also binding

- The evaluator gate has no override. The orchestrator's "FAIL, cycle = max" text and the README say it: the owner can grant more rounds, but the scripts will not open or merge a PR on an evaluator FAIL.
- The three design options are used whenever the design gate escalates a REFUTE, also before the budget is spent.
- The pre-squash call is written out in the role text as one exact command block, with the base fetched just before and the prefix from the rendered change root.
- `check-pr-mergeable.sh` runs the gate check right after step 0, before the CI wait. Exit 4 goes into its header and into the role's step 7.
- The new script strips inherited `GIT_*` variables the way `assert-phase.sh` does (`lib/git-child-env.sh`).
- `core/workflow-state.template.md`, the circuit-breaker table and the "lost ports" line are part of task 3.1.

## Risks

- A `ref` may name any file in the run's record, for example `design.md`. The script checks that a report exists, not what it says. Stated in the README.
- `gh pr create` itself is a plain command, so an orchestrator that ignores its role text can still open a PR. Then `check-pr-mergeable.sh` and the merge both refuse. Stated in the README.
- A lane that runs during a sync keeps its own copies of the scripts, as today.
- Existing tests for the three callers need logs with complete verdicts. Their helpers are extended. No existing assertion is weakened.

## Gate-Chain Implications Checklist

This repo has no commit hooks, and the change touches none. Not applicable.
