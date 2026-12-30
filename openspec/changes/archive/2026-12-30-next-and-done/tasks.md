## Standing Constraints

- [C1] Before anything else, write a test that tries every short sequence of events and checks that the review order holds and nothing loops for ever; show it red on two old defects.

## Tasks

- [x] 1. The decision function, its two layers, the facts reader, `done`, the replay and its results (written in
  Planning, by the owner's decision; revised after design round 1)
- [x] S. The sweep of `decide` over a model of a run, written first (owner's decision), and what it found
  (`test/next-sweep.test.js`). Shown red on old defects, each put back in `lib/next/decide.js` for one run and then
  restored (C1): an answered question sent the final reviewer ahead of the evaluator ("order" failed); a final
  confirmation with no passed evaluator gate raised "reported stale" ("raise" failed); a passing verdict with an
  unreadable commit reran for ever ("progress" failed); split reviews stayed unsettled after `proceed-to-delivery`
  ("raise" failed)
- [x] E1. Evaluation 1: only a report in the run's record is handed on, and a refusal without one asks for no change;
  and its smaller notes. The split of `decide` is left for its next change
- [x] G. No verdict of the run may state a `head_sha` that is not a commit id; the covering verdict is taken without
  repeats, as the gate script takes it
- [x] 2. `lib/cli/next.js`: `next` and `done`, `--json`, `--out`; register in `bin/concertino`, help and completion
- [x] 3. Tests of `decide` on made-up logs: every action type, the order rule, budgets and grants, and one test per
  finding, named `finding 1` to `finding 8`
- [x] 4. Tests for design round 1:
  - [x] the split final reviews: each of the three options leads to a next step, the refuting report is passed (both
    when both refuse), a `BLOCKER` is not one of the two reviews
  - [x] a problem raise answered `halt` finishes; unanswered it waits
  - [x] a verdict whose commit cannot be read raises a problem, and never loops on the evaluator
  - [x] a `check-gate-verdicts.sh` that did not run is a problem
  - [x] `done` for a raise needs a raise offering its options; for a wait, the answer or the return it waited for; an id
    naming a commit that is not behind HEAD is refused
  - [x] a child with no recorded return: `wait` names the record to write, and after it the run goes on
  - [x] a token counts only from an orchestrator question that offered it
  - [x] a passing verdict with no readable commit raises; one reported stale on HEAD raises; three stale passes raise
  - [x] with the design gate not passed, or delivery begun, an outstanding agent or open question still answers "not
    covered"
  - [x] hostile values (a quote, `$(...)`, a backtick, a newline, a leading dash) in the ticket, escalation id, agent
    id, worktree, branch, report path and commit: no command and no git call carries them, the action is `raise`
  - [x] at slow speed a lone final refusal goes to the executor, and rework after a split that changes nothing is caught
  - [x] design round 3 and the security review: a confirmation or an answered question never puts the final review
    ahead of the evaluator; hostile values and worktrees (`test/next-safe.test.js`)
- [x] 5. Tests of `facts`, `done` and the command on a made-up repository and run log: same answer twice, a missing
  worktree, a stale pass, evidence required by `done`
- [x] 6. A test of the replay on made-up logs: inferences, exclusions, an unexplained kind, and no id or text in its
  output
- [x] 7. In `docs/superpowers/specs/2026-12-28-next-action-design.md`, one line under Rollout: the shadow replay is in
  `lib/next/replay.js` and `docs/next-replay.md`. The lines for the eight findings are comments above their tests in the
  test file of task 3
- [x] 8. `changed-files.md`, gates, commit
