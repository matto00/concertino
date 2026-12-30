## Skeptic Report — design gate (round 3, skeptic-design-3.md)

### What I verified (with evidence)
- `assert-cwd.sh` printed READY for this worktree and branch. `prior-reports.sh` printed `READY count=2`.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta, all of `lib/next/*.js` (including the new
  `safe.js`) and `core/scripts/check-gate-verdicts.sh`.
- Replay on the saved logs: it ran, and `diff` of its output against `docs/next-replay.md` was empty. 475 logs,
  3033 steps, 2494 agreed, 539 disagreed, 0 unexplained.
- Probes through the real `facts.gather` and `decide` on a made-up repository and run log (my scratch directory,
  `sk3/probe.js`, `probe2.js`). Positive control: an evaluator `PASS` and a final `CONFIRM` on HEAD gave `finished`
  with both gates covered; a `PASS` alone gave `spawn skeptic final`. Outputs are quoted as "probe A" to "probe E".
- `safe.js` shapes against the saved logs (counts only): every recorded worktree, branch, speed, harness, commit and
  escalation id passes, so the shapes refuse none of them. The agent ids in this repository's own run logs pass too.
- Not run: the test suite (no tests or CLI exist yet, by design).

### Stated selection criterion
"The owner ordered: rules as running code, replayed on saved logs, before design review. The rules are therefore
**in the code**, not here." (`design.md`, Context). No other axis is stated.

### Prior change requests
- skeptic-design-1.md #1: "**The slow speed's split review has no way out** ... Required: every offered option leads
  somewhere, the refuting report is passed (both when both refute), and only PASS or REFUTE verdicts count as one of
  the two reviews." — RESOLVED (`decide.js`: `splitSettled`, the `refusing` block, `reports`, `finalVerdicts`).
- skeptic-design-1.md #2: "**A `problem` raise cannot be answered** ..." — RESOLVED (`halt` and the open escalation
  come before `state.problem`; the option is `retry-problem`, listed in `design.md`; `done` accepts the raise).
- skeptic-design-1.md #3 (unreadable commit): "**An unreadable commit is read as "code changed", and then nothing is
  bounded.** ... Required: unknown becomes a problem or a bounded raise." — RESOLVED (`changedSince` returns null;
  `moved()` is now called on a passing verdict too; probe E raises).
- skeptic-design-1.md #3 (script did not run): "Treat a script that did not run as a problem." — RESOLVED (`facts.js`,
  `![0, 1, 4].includes(r.status)`).
- skeptic-design-1.md #4 (`raise`, `wait`): "**`done` accepts without the evidence that `done_when` names.**" —
  RESOLVED (`done.js`, the `wait` and `raise` branches).
- skeptic-design-1.md #4 (made-up id): "Either check that the record up to that position yields that action, or state
  this limit in the design and spec." — RESOLVED (both `design.md` and the spec requirement now state it).
- skeptic-design-1.md #5: "**Finding 3 is still open where no return is recorded.** ..." — RESOLVED (`design.md` "No
  recorded return"; `wait` carries the `agent.return` command).
- skeptic-design-1.md #6 (pooled values): "`chosen` pools the values of every accepted answer ..." — RESOLVED
  (`picked` keeps only offered values).
- skeptic-design-1.md #6 (question after an executor): "Decide where an orchestrator question's answer goes, or record
  it as a gap." — RESOLVED (`design.md`: to the executor).
- skeptic-design-1.md #7: "**The replay list explains some rows with a claim the logs contradict** ..." — RESOLVED
  (entries are narrowed by `context` or `why`; replay reproduced).
- skeptic-design-1.md #8: "**`tasks.md` must carry the above.** ... Make task 6 one thing" — RESOLVED (tasks 4 and 7).
- skeptic-design-2.md #1: "**A passing verdict with an unreadable commit re-runs its reviewer for ever** ... Required:
  a passing verdict whose commit cannot be read raises a problem ..., and a re-review that is `STALE` although the
  verdict is on HEAD (or repeats past `TRIES`) ends in `raise`. Name both cases in task 4." — RESOLVED (the
  `if (v.passed)` block; task 4). The stale-on-HEAD raise as written also catches a case that is not stale: change
  request 1 below.
- skeptic-design-2.md #2: "**`next` returns an action for parts it says it does not cover** ... Required: either answer
  "not covered" there, or change the spec ... Add the test to task 4." — RESOLVED (both `uncovered` returns precede
  the `open` and `child` blocks; task 4).
- skeptic-design-2.md #3: "**State the `done` limit in the spec**" — RESOLVED (spec, "Done is checked on record").

### Criterion drift
Unchanged.

### Verdict: REFUTE

Every earlier request is met. The probes found two places where the order rule, which is an acceptance criterion, does
not hold, and one where the new "untrusted record" requirement does not. All three are small fixes in `decide.js` and
`facts.js`. The replay cannot show the first two: its `covered` is computed apart from the gate statuses, while
`facts.gather` leaves `covered.final` false whenever the evaluator gate is not `ok`.

### Change Requests

1. **A final `CONFIRM` with no passed evaluator gate is a dead end with a false reason** (`decide.js`,
   `if (v.passed)`; `facts.js`, the `if (ok('evaluator'))` block). Probe A: code committed, a final `CONFIRM` on HEAD,
   no evaluator verdict. Probe B: evaluator `FAIL`, then a final `CONFIRM` on HEAD (a fix that skipped the evaluator).
   Both give `raise | the final review of HEAD is reported stale | retry-problem,halt`. Nothing reported it stale:
   the script was never asked. `retry-problem` changes nothing (same answer after it is recorded), so the only way on
   is `halt`. The ticket says the evaluator comes before the skeptic after any code change. Required: when `v.gate` is
   `final` and `reviewed` is false, the next step is the evaluator (with its existing bounds), before the stale-on-HEAD
   raise. Add probes A and B to task 4.

2. **The reply path sends the skeptic ahead of the evaluator** (`decide.js`, the reviewer-came-back block:
   `if (reply) return run(role, gate, ...)` comes before `if (gate === 'final' && !reviewed)`). Probe C: the final
   skeptic asked a question, the evaluator's `PASS` is on older code, the question was answered; the answer is
   `spawn skeptic final`. Required: the `!reviewed` test applies to this path too (say whether the answer travels with
   the evaluator or waits). Add it to task 4.

3. **A `head_sha` that is not a commit id reaches git, and can finish a run** (`facts.js`, `passSha` and the
   `check-gate-verdicts.sh` call; `core/scripts/check-gate-verdicts.sh`, `stale_check`). The script reads `head_sha`
   from the log itself and hands it to `git cat-file`, `merge-base` and `diff` with no shape check. Probe D: both
   passing verdicts with `head_sha` = `HEAD` give covered `true` twice and `finished`. The spec says a log value enters
   a git call only with the strict shape of its field, and `design.md` says only through `safe.js`. Dash-leading values
   are stopped by the script's `cat-file` today, so this is not an option injection; it is a moving revision name
   accepted as a reviewed commit. Required: `facts` holds both passing verdicts' `head_sha` to the `commit` shape before
   running the script (a problem, or not covered), with a test. If the gate script itself is to be hardened, that may
   be a follow-up, and `design.md` should then say what the script still does.

### Non-blocking notes
- `retry-problem` is read by no branch. It helps when the fix is outside the log (a worktree, the speed file, a base
  merge). For a problem in the record itself (probe E: a passing verdict with no `head_sha`, which `emit-event.sh` does
  not require) the same raise returns and only `halt` moves. Either re-run that review when `retry-problem` is chosen,
  or say in `design.md` that such a run can only be halted. CON-341 will meet this.
- `done` answers "the commit the action names is not behind HEAD" for any id with a commit once the run has ended,
  because `gather` returns before reading HEAD.
