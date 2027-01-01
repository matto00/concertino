## Context

`lib/next/decide.js` is one pure function from a run's state to the next action. `lib/next/facts.js` builds the state
from the log, git and the gate scripts. It covers the first executor to the last review and answers "not covered" for
setup, planning and delivery. See the proposal for why.

### Measured on this repository's run logs (154 logs, before the change)

| What | Count |
|---|---|
| Evaluator and final-review verdicts | 394 |
| of them carrying `findings` (the field is new) | 3 |
| passing verdicts with a `record` finding | 0 |
| Refusals | 88 |
| with a later verdict and both commits readable | 47 |
| of those: code changed | 45 |
| of those: only planning documents changed (the loop gap below) | 2 |
| of those: only reviewers' reports or state files changed | 0 |
| Runs with no `run.end`: `next` says planning / delivery / wait for an executor | 4 / 2 / 1 |
| Worktrees present now with uncommitted files: today's definition / the new one (of 9) | 2 / 3 |
| Replay before the change: steps compared / agreed | 762 / 392 (297 of the rest: no design gate on record) |

`planningChanges` (D1), run as a throwaway script over the 6 recorded verdicts that carry a `tree` and still have their
worktree: all readable; each lists only files edited or merged since that review. On this change's own first design
review (every planning file untracked at the verdict) it lists exactly the files revised afterwards, not the untouched
untracked `ticket.md` and `.openspec.yaml`, which the `HEAD` comparison would have listed.

So the notes step cannot be checked against any recorded run. It is checked by tests only.

Since these counts the base moved to CON-342: no agent waits for or records an answer; a question is raised with
`answer_via=form`, a spawned orchestrator ends its turn with `ESCALATION <id>`, its messages are one line
(`ESCALATION <id>`, `DONE <pr>`, `BLOCKED <reason>`), a resumed run reads the answer with `concertino verify`, and
`lib/next/answers.js` closes a form question only with an owner or driver answer. CON-345 (removing the dashboard) may
merge before this change; the counts on events (D5) stay harmless if it does.

## Goals / Non-Goals

**Goals:** close the four gaps; make the orchestrator follow `next`; delete the replaced text and counters; keep every
rule that `next` does not hold.

**Non-Goals:** planning and delivery (CON-343, CON-344); stack reviews (a `STACK-<n>` run has no design gate, so `next`
answers "not covered", and its section keeps its own prose with its round limits); CON-352's rule; moving standing
constraints into events; a config switch to turn `next` off.

## Decisions

### D1. The notes step

The step and its check share one predicate, `listDue`, so neither can apply without the other. Let **R** be the latest
final-review `CONFIRM` since the run started, when it is also the latest final-review verdict. `listDue` holds when all
of these do:

1. R exists and the code is complete: both reviews cover it, by their own passing verdicts for the final one (not an
   owner override of a final refusal, and at `slow` two `CONFIRM`s on R's commit, not a split the owner let pass).
2. **R's list is not empty.** Its sources are R, at `slow` the other `CONFIRM` on R's commit, and the latest evaluator
   pass **before R**: those that carry a `record` finding. Fixed by R, so an evaluator run after R changes nothing.
3. No auditor is out.
4. The change folder was not archived after R: it is not the case that R's `tree` is readable, holds no archived folder
   of this ticket, and the worktree does.

With `listDue`:

- **Step:** no executor has returned a result after R → `resume executor` (gate `final`) with
  `inputs.fix_before_merge` = the sources' reports, before anything else, the "delivery" answer included. An executor
  that returns nothing or an error leaves it due, bounded by the existing three tries.
- **Check:** an executor has returned a result after R → `facts` asks `planningChanges(R.tree)` (below) and runs
  `recordProblem` (CON-328) on each path. No hit → `finished` (or "delivery"). The `blocking-rule` spec requires that a
  path a record finding may not name sends the change back through the gates; code outside `openspec/` and the specs
  are already caught by the gate scripts' own comparison, and uncommitted code by D2.

Without `listDue` neither happens: a confirmation with no list (every old one, none records `findings`), an override, a
split the owner let pass, and a folder archived since R. In the last case code and specs are still compared by the
gate scripts, and no edit is asked for, so there is none to check. A run already incomplete (the executor changed code
or specs) takes the ordinary path to a review; it is never `finished` there.

The log does not say what an executor was sent to do, so any executor run after R counts as the list's: also a fold-in,
an answered question or a fix asked for during delivery (the auditor's `STALE` itself re-runs reviewers, not the
executor). Taken for the list's by mistake it can only add a review; what it can cost is the list itself, record edits
to the change's own documents, left unapplied.

`done` does not have its own version of this: it runs `decide` over the log up to the action's position, with the
worktree as it is now, and when that answers the list step it asks for a returned executor and a clean tree, not a new
commit (an edit that needs another file is returned as a note, not made). Any other executor action keeps its own
conditions.

Any hit: the evaluator, then the final review (the final review directly once an evaluator has passed after that
executor). The new confirmation is the new R: its tree holds the edit, so the edit is not asked about again. If it
carries its own list the step is due again, as today's prompt does. When the lists of three confirmations of a
delivery have each led to another final review, `next` raises (`retry-executor`, `halt`) instead of applying the next
one. An executor's answered question goes back to it before `finished` or "delivery", with the list again when it asked
in place of the edits. A run that returns nothing or an error does not take the answer; after three such runs `next`
raises. "Cannot tell" (no `tree`, which `emit-event.sh`
omits when it cannot take one, or one git cannot read) is a hit once. If two confirmations of this delivery that
carried a list and were followed by an executor cannot be told, `next` raises (`retry-problem`, `halt`) instead; a
`retry-problem` answer runs the review again.

**`planningChanges(tree)`.** A verdict's `tree` is the whole worktree, untracked files included, so it is compared with
the worktree as it is now, never with `HEAD`: the blobs `git ls-tree -r <tree> -- openspec` lists against
`git hash-object` (without `-w`) of every path `git ls-files -co --exclude-standard -- openspec` lists that is a file on
disk. `ls-files -c` also lists a file deleted without `git rm`: such a path is absent, so it differs exactly when the
tree holds it. Uncommitted and
committed edits are both seen, a file that only went from untracked to committed is not, and nothing is written, so
`next` still writes nothing. Left out: the reviewers' own reports (`evaluation-N.md`, `skeptic-design-N.md`,
`skeptic-final-N.md`), `workflow-state.md`, and the `## Standing Constraints` section of `tasks.md` (the orchestrator
adds bullets there after a verdict; the rest of the file is compared). The result is the differing paths, or "cannot
tell".

Rejected: keeping `snapshot` / `check-since` in the prompt. `next` would not know the result, so a resumed run would
answer `finished` over a failed check.

### D2. No reviewer over uncommitted changes

The one helper that starts a role turns an evaluator or skeptic action into an executor action while the tree is dirty,
so every path to a reviewer is covered. "Dirty" widens from "outside `openspec/`" to: anything outside
`openspec/changes/`, or a spec delta inside it. Planning files and reports in the change folder are still allowed, as
they are normally uncommitted. CON-352 will later replace this one assignment in `facts` with its own definition
(its "new report" rule belongs where verdicts are read, `verdicts.js`, and is not built either).

### D3. A refusal fixed only in planning documents

One function, `unchangedSince(refusal)`, answers every "did the fix change anything": no code changed, and either no
executor has returned after the refusal (the refusal then goes to the executor, as today) or `planningChanges` of the
refusing verdict's `tree` (D1) is empty. It is used by the returned executor, by the standing used-up budget wherever
that is asked, and by `done`: an executor action after a refusal needs a new commit **or** a fix `unchangedSince` sees
as a change, so `done` never refuses what `next` accepts. The split-review question (`splitSettled`) stays about code.
A verdict with no readable `tree` keeps today's answer (code only). A change that does not satisfy the reviewer costs
one more review round, which the budget bounds. When the evaluator's pass still covers the code, the next review after
a final refusal is the final one.

### D4. No unproven worktree

`facts` keeps the recorded path local and sets `state.worktree` only after the ownership and branch proofs. The two
problem messages about it no longer quote the path.

A raise that says `replaces=<id>` replaces that earlier one: it is not waited for and its answer chooses nothing. Two
questions that only share their options both keep their answers.

### D5. Values the orchestrator no longer keeps

Every covered answer, `raise`, `wait` and `finished` included, carries `eval_cycles` and `executor_runs` (the values
the record holds once that action starts). The orchestrator puts them on `agent.spawn` / `agent.resume`, and after
every review verdict emits `phase.enter` (`Execution` when the next action builds, `Evaluation` otherwise) with them,
so the dashboard sees the last refusal even when a budget question follows it. A spawn or resume also carries: executor
`debug_attempts`; evaluator `last_round` (this refusal would use the last round), `dev_port`, `backend_port`, `clean_worktree`; skeptic `dev_port`,
`backend_port`, `round`. Ports come from `run.start` and are held to a number shape.

### D6. What the prompt becomes

One section, "Building and review", replaces "Phase 2", "The two execution counters", "Legacy state file", the
evaluator and skeptic rows of "Signal Types", "Resolves in-loop" for execution and final review, and the matching
rows of "Circuit breakers". It says:

- Loop: `concertino next <ID> --json`, do that one thing, `concertino done <ID> <id>`; repeat.
- Each action: `spawn`/`resume` (pass `inputs`, but never an answer's value: for each entry of `inputs.answers` or
  `inputs.answer` the role gets `ESCALATION <id> is settled` and runs `verify` itself; record the event with `gate=`,
  the counts and `reason=` when asked); `run` (the command as given); `raise` (through "How to raise one", with exactly
  its options and `answer_via=form`); `wait`; `finished` (delivery, or stop on `status=halted`).
- `wait` for an answer waits for nothing: handle the pending id as "How to raise one" does (spawned: end the turn with
  `ESCALATION <id>`; root: `concertino ask` and the form; on resume `concertino verify`, then its table, whose counted
  returns bound it).
- `wait` for an agent: a child this session started is its blocking call. After any child
  returns with a result and no hook recorded it, the orchestrator records `agent.return` itself (`outcome=finished`);
  `next` and `done` need it. For a child it holds no call for, it checks for the commit or report first. When not, run
  `sleep 540` at most 3 times, asking `next` after each; still `wait` after the third (27 minutes): record
  `outcome=empty` and ask `next`, whose own three tries then bound the reruns.
- A sub-agent's returned question or `ESCALATION` is raised, as that role, before `next` is asked again.
- After each review verdict: the constraint review, as today. Never emit a verdict yourself.
- **When `next` cannot be followed** (an exit status other than 0 or 3, no parseable answer, an unknown action or role,
  `done` still not done after the action was carried out twice, or "not covered" for a part you are not in): raise a
  blocker with its output. Never start a reviewer, clear a gate or go on to delivery on your own judgement. Doing
  something other than the answer is itself an escalation.
- A stack member (`STACK_HOLD`): when the answer is the final review, offer the ticket instead.
- Delivery: after a building step taken while a PR is open, push before repeating the refused call.

Kept outside that section, because `next` does not cover them: "A verdict counts only with its record" and "Never emit
the `verdict` event yourself" (for the design gate, stack reviews and delivery alike). The telemetry section keeps
`phase.enter` at phase changes; its counts now come from the latest `next` answer and are left out where there is none.

The stack section gains what it took from the deleted text, since `next` answers "not covered" for a `STACK-<n>` run:
spawn the evaluator, on `PASS` one cold final skeptic (at `slow` two, both fresh, and a split between them goes to the
owner as today); a `FAIL` or `REFUTE` goes to "A fault"; (the guardrail against a second `resolve-speed.sh` call is
reworded to allow this one)
the limits are `executionCycles` and `skepticFinalRounds` as `resolve-speed.sh <speed>` prints them for the stack's
`run.start`, plus one for each recorded `budget.grant` of that gate; the count is the evaluator `FAIL` verdicts, or the
final-gate `REFUTE` rounds, in the stack run's log since its last delivered run; at the limit, escalate with the same
three options as today. The evaluator is spawned with `LAST_ROUND=true` when one more `FAIL` reaches its limit, and
reports the count in its header. A stack fix gives the member's executor no `debug_attempts`, so it uses the default
its role states.

Sections that send work back into the loop (Delivery's stale verdicts, auditor `STALE`, Address-Failure, the fold-in
paths) say "ask `next`". "Fix before merge" keeps only its design-gate part, in Planning. The design gate's text and
budget stay (CON-343). "Acting on a ruling" loses its `EXECUTION_CYCLES` sentence: for the evaluator and final gates
`next` answers an extension with the `run` that records `budget.grant`; the design gate is recorded as today.

### D7. `workflow-state.md`

Removed: `EXECUTOR_RUNS`, `EVAL_CYCLES`, `EXECUTION_CYCLES`, `SKEPTIC_FINAL_ROUNDS`, `SKEPTIC_CYCLE`,
`DEBUG_ATTEMPTS`, `LAST_EVAL_VERDICT`, `LAST_EVAL_REPORT`, `LAST_SKEPTIC_VERDICT`, the two agent ids,
`SECOND_FINAL_GATE_SKEPTIC`, `EVALUATOR_CLEAN_WORKTREE`. `SKEPTIC_DESIGN_ROUNDS` stays for planning.

Readers of what is deleted, and what each does instead:

| Reader | Read | After |
|---|---|---|
| `check-cycle-budget.sh` and its test | `EVAL_CYCLES`, `EXECUTION_CYCLES` | deleted; README rows removed |
| evaluator role | `EVAL_CYCLES` input, `EXECUTION_CYCLES` | `inputs.last_round`; report header from `inputs.eval_cycles` |
| executor role | `DEBUG_ATTEMPTS` | `inputs.debug_attempts`; in a stack fix, the speed's default |
| orchestrator role | all of them | `next` |
| `check-constraints-carryover.sh` | `CONSTRAINTS*` | unchanged |
| executor, evaluator, skeptic | `CONSTRAINTS`, review base fields | unchanged |
| dashboard (`reducer`, `format`, drilldown, fleet) | event fields `eval_cycles`, `executor_runs` | unchanged (D5) |
| `check-gate-verdicts.test.sh` D-asserts, other role-text tests | orchestrator sentences | updated; the rule's behaviour is asserted in the `next` tests |

### D8. Runs already under way

`next` reads only the log, worktree and config, so an old run is continued by asking it; the old counters are ignored
and budgets are counted from the events. Differences: a budget extension recorded only by raising `EXECUTION_CYCLES`
(before CON-340 events) is not seen, so the question is asked again; an executor spawn with no recorded return answers
`wait`, which the fresh-session rule in D6 resolves; a verdict without `findings` gets no notes step, and one without
`tree` compares code only, as before (with no `findings` it also has no list, so D1 never compares it). A run whose orchestrator session is still alive keeps the prompt it was started
with and is not affected. `concertino` itself runs from the installed checkout, so `next` is new at once; nobody calls
it until a project syncs.

### D9. Tests

`next-decide` and `next-sweep` cover the new states (findings, stray path, planning change, dirty tree at every
reviewer path). `next-run` also covers, in a real repository: planning files untracked at the verdict with nothing
changed (no re-review; after a refusal, the executor), an uncommitted stray edit after the notes step (a review), a
constraint bullet added to `tasks.md` (not a change), an uncommitted deletion, an unreadable tree (re-reviewed once,
then raised), a confirmation with no `tree` and no list (`finished`), at `slow` a list on the first confirmation only
with a stray edit (a review), an archive after R (no step, no check), a planning-only fix that is not committed (`next`
and `done` agree), and a question raised again with the same options (the old one is not waited for). It walks a real repository through each action type and, at each, builds the state twice from
disk as a fresh session would, carries the action out and checks `done`. The replay is run on the same logs before and
after: totals must not get worse, and `docs/next-replay.md` is regenerated with the notes text corrected.

## Risks / Trade-offs

- A wrong rule now stops or misorders every run. Mitigation: any deviation is an escalation; the gate scripts still
  refuse the PR and merge on their own; `next` clears no gate.
- A planning edit that fixes nothing buys a review round (D3). Bounded by the budget.
- Projects that auto-sync get the new prompt at their next cleanup; helio sets `skipSync`. The PR states this under
  what happens on merge.
