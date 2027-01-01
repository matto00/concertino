## Evaluation Report — EVAL_CYCLES=2 (evaluation-7.md)

Reviewed head: fb327720d43b31a28aa5ade59bf73a7c6b5a93a9, against base 19b076f69931e9bfa4b2c4ec5262a2f6f4b96e5c. Since evaluation-6.md: the report was committed (4a464aa4) and main with CON-341 was merged in (fb327720).

### Phase 1: Spec Review — PASS
Issues: none. Both tickets' behaviour is kept in the resolved files: `decide.js` pairs final verdicts only when they count and no executor changed anything since; `facts.js` uses the shared worktree check with CON-341's `recorded` path and `uncommitted`; `verdicts.js` exports both `unclean` and `executorReturned`; `orchestrator.md` points at CON-341's list check and keeps `--no-renames --ignore-submodules=none`.

Passing verdicts in `lib/next` after the merge:
- The gates (`facts.js` through `judge`), `finalVerdicts`, the other confirmation in `standsWith`, `listRun`, the last verdict in `decide` and `done.js` apply the rule, the last four with the log that keeps its repeats.
- `listDue` reads the latest final verdict and requires the final gate `ok`, which applies it.
- The refusal counts, `standing` and `outOfRounds` read refusals, which the rule does not touch.
- The one passing read without it is `passAt` in `standsWith`, the evaluator pass that bounds a confirmation's lists (see the suggestion).

`uncommitted` in `facts.js` kept as CON-341 wrote it, with `--ignore-submodules=none`: agreed. No gate reads it. Where the verdict's measurement is stricter, `next` sends a reviewer whose pass does not count, asks at most three times and then asks the owner, so it stops and does not pass. Where `uncommitted` is stricter, the executor is asked to commit, within the same bound.

### Phase 2: Code Review — PASS
Gate: `run-gate.sh CON-352 test` answered `REUSED test` for commit fb327720. The stored log ends `test runner: 224 of 224 files passed, 0 failed, 0 not run` and `exit status: 0`. No suite was started by this review.

- Run here: `next-decide` 69, `next-run` 18, `next-sweep` 7, `next-safe` 16, `next-owner` 9, `verdict-clean` 28 passed, none failed.
- The two cases the merge added can fail: on a scratch copy, removing the rule from the other confirmation fails "an unclean confirmation is not the other one that makes it due", and removing it from `listRun` fails "an unclean confirmation's list does not count". One case each, 68 passed.
- The changed files under `scripts/concertino/` differ from `core/scripts/` only by the header line.
- `planning.js` now answers "cannot tell" when a document cannot be read, with a test in `next-run.test.js`.

Issues: none.

### Phase 3: UI Review — N/A

### Overall: PASS

### Non-blocking Suggestions
- `lib/next/decide.js`, `standsWith`: `passAt` takes the latest evaluator pass before the confirmation whether or not it counts. It only selects which record-edit lists are gathered, and the gates judge the latest verdict on their own, so no pass is counted by it. `next` asks the evaluator again before a skeptic, so an uncounted pass there takes a run that did not follow it; where the owner cleared that pass, keeping its list is right. Nothing to change unless the rule should read the same in every place.
