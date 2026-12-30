## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed commit: `b402a8f5cb490a570f773da2c8d41a20085110fa`. Base: `b68e2cb43a7b6f7ea42285105c1f3616ce99f46c`.

### Phase 1: Spec Review — PASS

Issues: none that block.

- The ticket's six "Done when" items are met. The replay on the saved logs reproduced `docs/next-replay.md` byte for
  byte (`cmp`). The eight findings each have a test named `finding N`.
- "Must not": no live run, no prompt change, no gate marked. All tasks are ticked and match the diff. No scope creep.
- C1: `test/next-sweep.test.js` exists and passes. No record that it was shown red was found in the change directory
  or commit messages, so this was checked here. With `decide.js` from `a4d4652` and from `40eb58e` in a scratch copy,
  4 of the 7 sweep tests fail. Mutations made in memory only (a silent reviewer retried without bound, an executor
  retried without bound, the two final-review order guards removed) each turn at least two tests red.
- `NEXT_SWEEP_DEEPER=1` on the current code: 7 of 7 pass (206 s).

### Phase 2: Code Review — FAIL

Gate: `npm test` through `run-gate.sh` answered `REUSED`. The log was read: command `npm test`, commit `09ffdeb`,
212 of 212 files passed, exit status 0, the `next-*` files and all sweep subtests included. `git diff 09ffdeb HEAD`
touches only two files under `openspec/`.

The changes made after design round 3 were probed. The worktree proof, the `head_sha` guard, the id and gate shape
checks and the order guards held in reading and probing. No path was found by which a log value reaches a shell or git
unchecked, or by which git runs outside a worktree of the project. One issue, in how report paths leave `next`.

Issue 1. `inputs.report` can carry a log path that is not a report of this run.

- `lib/next/decide.js:246` (`review`) passes `(lastOf('evaluator') || {}).ref` without asking `state.hasReport`.
- `lib/next/decide.js:307-308,329,334` takes `before` from the last verdict whether or not it has a report, and
  passes `before.ref`.
- Probe: an evaluator `PASS` naming `/etc/hostname`, then an executor returns. The answer is `resume evaluator` with
  `report: "/etc/hostname"`.
- Probe: an evaluator `FAIL` naming `/etc/hostname`, then an executor that changed nothing. The answer is
  `resume executor` with `report: "/etc/hostname"`.
- Probe: the same with `ref: ""`. The answer is "no code changed since the refusal" with an empty report. That
  contradicts the rule in `verdicts.js` and in `decide.js` itself that a verdict with no usable report is no verdict
  (`standing()`, `roundsOf` and the `!state.hasReport(ev)` branch all apply it).

The shape check in `safe.js` only asks for an absolute path, so any readable file named in the untrusted log is handed
to an agent as "the report to read".

Other checklist items: readable, tests meaningful (checked by the mutations above), no secrets or local paths in
committed files, no log ticket ids in committed files. `decide` is one function of about 370 lines; see suggestions.

### Phase 3: UI Review — N/A

No UI in this change.

### Overall: FAIL

### Change Requests

1. In `lib/next/decide.js`, let a path enter `inputs.report` only from a verdict that `state.hasReport` accepts. This
   applies to `review()` (line 246) and to the executor-came-back branch (lines 307-334). In that branch a refusal
   with no usable report must not be treated as a refusal (no "no code changed since the refusal", no report passed).
   If `splitRework` still needs a verdict's position, keep that separate from the report it passes. Add tests to
   `test/next-safe.test.js` or `test/next-decide.test.js` for the three probes above: a ref outside the run's record
   on a `PASS` and on a `FAIL`, and a `FAIL` with no ref followed by an idle executor. Run the sweep afterwards.

### Non-blocking Suggestions

- `lib/next/decide.js:213`: a design `CONFIRM` after the last step resumes the executor before any budget check, so a
  spent budget does not hold there. The sweep's `overBudget` excludes this case and `design.md` ("A spent budget
  holds") does not list it as an exception. State it, or apply `standing()` first.
- `String()` on a log field that is a crafted object (for example `"verdict":{"toString":null}`) throws in
  `gate-verdicts.cjs` `oneLine` and would in `verdicts.read`. The command exits 1 with a TypeError instead of `raise`.
- `ownWorktree` accepts any listed worktree of the project, the main checkout and another ticket's included. Comparing
  the worktree's branch with `run.start`'s `branch` would stop `next` from naming the wrong tree.
- `done.js`: after an owner answers `retry-executor`, the position is an answer event and no refusal may be waiting,
  so `onlyAnswer` lets `done` pass with no new commit for an action that was a retry.
- `lib/next/replay.js:160`: `uncoveredByNext` is never used. Lines 140-141: the `context()` filter's first clause is
  subsumed by the later `e.kind === 'verdict'`.
- Record in `tasks.md` how C1's "red on two old defects" was shown.
- Split the body of `decide` (executor came back, reviewer came back, verdict came in) into named functions when it is
  next changed.
