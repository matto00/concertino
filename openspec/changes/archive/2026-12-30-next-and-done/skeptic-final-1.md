## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit: `156719f88799e8b4c7a15b6e19c6f53e4833f4ae`. Diff base: `b68e2cb43a7b6f7ea42285105c1f3616ce99f46c`.

### What I verified (with evidence)

- `assert-cwd.sh` printed READY for this worktree and branch.
- Read `ticket.md`, `design.md`, `tasks.md`, the spec delta, all of `lib/next/*.js`, `lib/cli/next.js`, the gate script
  with `gate-verdicts.cjs` and `verdict-repeats.cjs`, `docs/next-replay.md`, and the sweep test. The fixes after design
  round 3, which no design review saw, were read as new code.
- `run-gate.sh CON-331 test` answered REUSED. The log was read: `npm test`, commit `156719f` (the reviewed one), 212 of
  212 files passed, exit status 0, all five `test/next-*.test.js` files among them.
- Spot check: `SPOT-CHECK PASS test` (212 of 212 files). That run used 4 files at a time, because I did not put the
  core cap in front of the call.
- Replay on the saved logs: its output is identical to `docs/next-replay.md` (`diff` clean). 475 logs, 0 unexplained.
  The first section names what old logs cannot show. The file holds counts and kinds only.
- The sweep can fail: run in a scratch copy against `decide.js` from commit `40eb58e`, 4 of its 7 tests fail (8 or 9
  kinds of violation each). Against the current code it passes in the suite.
- Probes on a made-up repository through `gather`, `decide`, `done` and the real gate scripts:
  - refusal, fix, evaluator, second refusal, budget raise, `done` for the raise, `extend-final-gate`, the grant command
    run for real (`RECORDED kind=budget.grant`), `done` true, then the executor with "2 of 3 rounds";
  - a commit after an evaluator `PASS`, with or without a later `CONFIRM`, leads to the evaluator;
  - a commit under `openspec` only does not stale the pass, and both reviews then give `finished`;
  - 13 odd log lines and 6 odd `run.start` fields: no exception;
  - the `agent.return` line a `wait` hands out, without an agent id, is accepted by `emit-event.sh`.
- One read-only `next` on this run's own record answered `wait` for the skeptic, which was correct.
- Untrusted log values: the shapes in `safe.js` cover every value that reaches a command or git. The head_sha guard
  covers each verdict the gate script reads a commit from (evaluator, any gate; skeptic, final). A worktree that fails
  the proof gets no git call and no gate script.
- No `core/roles` or gate script is changed by the diff, and `next` has no write path.

### Acceptance criteria

- One action, inputs and proof: `decide.js` `build`, `raise`, `finished`, `uncovered`; `lib/cli/next.js`.
- Same action twice, unexpected state raises: `test/next-run.test.js`, the sweep's "answer" invariant, the probes.
- `done` checks the record: `done.js`; probes above.
- Evaluator before skeptic after a code change: held for committed code (probes, sweep). One edge below.
- Replay and checked-in list: verified above.
- Eight findings: tests `finding 1` to `finding 8` in `test/next-decide.test.js`.

### Verdict: CONFIRM

### Non-blocking notes

1. `decide.js`, the reviewer-came-back block (about lines 358 to 373): it does not look at `state.tree.dirty`. A final
   skeptic that returns with no verdict (or whose question was answered) while the tree holds uncommitted code is
   spawned again. Probe: evaluator `PASS`, silent skeptic, tracked file edited, answer `spawn skeptic final`. Nothing
   is cleared by it, since a verdict then meets the dirty check and goes to the executor, but one review is wasted and
   the evaluator has not seen those edits. Worth a guard before `next` drives a run (CON-341), and the sweep's "order"
   invariant could count a dirty tree as not reviewed.
2. `facts.js` lines 120 to 131: when the worktree proof fails, `state.worktree` still holds the recorded path, so the
   `raise` (and a `wait`, which is answered ahead of the problem) carries it in `inputs.worktree`. `next` runs nothing
   there, but a caller could. Clearing the field on a failed proof would close it.
3. The notes from `evaluation-2.md` still stand (the crafted-log `raise` ahead of `wait`, `done` after a
   `retry-executor` that needs no change).
4. Wording: "a evaluator verdict of this run names no commit id"; a `run.end` with no status reads "status undefined".
