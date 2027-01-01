## Evaluation Report — EVAL_CYCLES=0 (evaluation-2.md)

Reviewed head: `c3ad67207cfaaaf4ddef6f0660efd13a97d5e363`, against base
`19b076f69931e9bfa4b2c4ec5262a2f6f4b96e5c` (origin/main with CON-341, merged in).

### Phase 1: Spec Review — PASS

- Both requests of `skeptic-final-1.md` are done in `dee555b7`. The test now finds
  placeholders that do not start with a letter and `="..."` values. `proposal.md`
  says "double-quoted placeholder", which also settles the Fix before merge line of
  `evaluation-1.md`. Design D4 says what is not caught.
- Merge: the diff of the shipped files against origin/main holds only this
  ticket's edits. The one new CON-341 place with typed wording (`reason=<why>` on a
  spawn or resume) is in the file form, and `budget.grant reason=` kept the file form
  with CON-341's new sentence about `next`.
- CON-341 adds no other place where wording is typed into a command. `concertino next`
  and `done` take a ticket id and an action id. The command a `run` action gives is
  built by `lib/next/safe.js`, which holds every value to a fixed shape. The question
  of a `raise` action goes through "How to raise one", which reads it from a file.
- `workflow-state.md` has no `CONSTRAINTS`.

### Phase 2: Code Review — no code finding; gate red (environment)

- `test/command-free-text.test.js` alone: 7 of 7 pass.
- Probes on a scratch export of the head: each of `files="<...>"`, `msg="..."`,
  `note="<what happened>"` and `reason="<(optional) note>"`, added to the orchestrator
  role, fails the test.
- Gate `test` through `run-gate.sh`: **exit 1**, 221 of 222 files. Log:
  `.concertino/runs/CON-367/gate-logs/test-1798767019541-1264793.log` in the main checkout.

### Phase 3: UI Review — N/A

### Overall: BLOCKER

**Issue:** `test/scripts/rendered-scripts-drift.test.sh` fails one check:
"`rendered` lists scripts/concertino/check-cycle-budget.sh, which does not exist".

**Diagnosis:** the worktree's `scripts/concertino/.instrumentation-manifest.json` is
gitignored and was written before the merge. CON-341 deleted that script, so the
local manifest still lists it. It is not caused by this ticket's change: in a fresh
clone of the reviewed head (no manifest) the same test file passes, 42 of 42.

**Required:** refresh the worktree's render, as the test's own remedy says:
`concertino sync --config=<main checkout>/concertino.config.json --out=<worktree>`
(check `git status` afterwards for tracked changes), then resume the evaluator for
a full gate run on this head. The evaluator does not run it, since it writes files
in the tree under review.

### Non-blocking Suggestions
- The two from `evaluation-1.md` stand (`queue add --gate` and the PR comment in the
  driver skill; usage text in `lib/cli/help.js`).
