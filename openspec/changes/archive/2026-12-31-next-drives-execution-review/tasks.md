## 1. `lib/next`

- [x] 1.1 `facts.js`: set the worktree only after its proofs; widen "dirty" (design D2); ports, debug budget, clean
  worktree flag; planning-change and stray-path facts (D1, D3)
- [x] 1.2 `decide.js`: `listDue` for the notes step and its check, no reviewer over a dirty tree, `unchangedSince`, a
  re-raised question replaces the old one, step values (D1-D5)
- [x] 1.3 `done.js`: the same two predicates as `decide` (D1, D3); `verdicts.js`: read `findings`; `safe.js`: port
  shapes
- [x] 1.4 `replay.js` and `replay-explained.js` follow; regenerate `docs/next-replay.md`
- [x] 1.5 Tests: `next-decide`, `next-sweep`, `next-run` per action type from disk, and the planning-comparison cases
  of D9 (untracked and unchanged, stray uncommitted edit, constraint bullet, uncommitted deletion, unreadable tree
  once then raised, confirmation with no tree and no list, `slow` list on the first confirmation only with a stray
  edit, archive after R, uncommitted planning-only fix in `next` and `done`, a question raised again)

## 2. Prompt and state (CON-342 is taken in)

- [x] 2.1 Orchestrator role: the "Building and review" section, deletions and the pointers to it; keep the
  verdict-record rule; give the stack section its review order, fault handling and limits; update telemetry (D6)
- [x] 2.1a Delivery text: after a building step taken while a PR is open, push before repeating the refused call
- [x] 2.2 Executor takes `debug_attempts`; evaluator takes `last_round`/`LAST_ROUND` and writes its header count from
  `eval_cycles` (D7)
- [x] 2.3 Workflow-state template loses its budget fields (D7); delete `check-cycle-budget.sh`, its test and README rows
- [x] 2.4 Update the role-text tests; render this worktree with `concertino sync`

## Open design findings (round 4), binding on the build

Where these differ from `design.md`, these hold. Each gets a failing test first.

- [x] R4.1 A review after an executor run is a new round, also on one commit: refusals of one commit are one round only
  when no executor returned between them (`refusedRounds`, `earlierRounds`), with the `blocking-rule` delta, and a test
  that repeats uncommitted planning fixes until the budget question is raised
- [x] R4.2 Every place that pairs final verdicts (`finalVerdicts`, `confirms`, the refusing reports, the list's
  sources, `done`) counts only verdicts after the last executor run that changed something; both `slow` cases tested
- [x] R4.3 A question replaces an earlier one only when it says so (`replaces=<id>`, added by "How to raise one" when it
  raises again); two different questions with the same options both keep their answers, tested

## Standing Constraints

- [C1] The round-4 findings are built as R4.1 to R4.3 state them, each with a test that fails first
- [C2] From round-4's notes: a recorded `halt`, an open question and an agent that has not returned come before the
  list step

## 3. Verify

- [x] 3.1 The configured gates, and the replay before and after on the same logs
