## Skeptic Report — final gate (round 3, skeptic-final-3.md)

Reviewed HEAD b3acdd272a9345e3a705a635534f1ef72cd77de0 against 79841ee55f98f00c8927309afd1e65250d931f42 (resolve-review-base.sh, live).

### What I verified (with evidence)

- `assert-cwd.sh` printed `READY`. The only uncommitted path is `evaluation-3.md`.
- Gate: `run-gate.sh CON-339 test` answered `REUSED`; its log ends `216 of 216 files passed, 0 failed, 0 not run`, exit status 0.
- Spot check, run for real on cores 6-8: `216 of 216 files passed ... in 666.5s`, `SPOT-CHECK PASS test`.
- Read in full: `lib/next/decide.js`, `facts.js`, `done.js`, `verdicts.js`, `check-gate-verdicts.sh`, `gate-verdicts.cjs`, `answer-verify.cjs`, `test/next-owner.test.js`, and the diff of c6c6451 and f46db5c. Rendered copies of the two changed scripts differ from `core/scripts/` by the generated header only.
- The three security findings:
  1. Coverage by silence: with a cleared review gate, `facts.js` counts a gate covered only on a `COVERED <role>` line; neither that nor `STALE` is a problem with a stated way out. `covers` prints it only when `STALE` and `FAILED` are clear, and `lib/next/facts.js` is its only caller.
  2. Older answer outliving a newer one: gate status, `splitSettled` and `letGo` all go through `ownerAnswer`, which reads only the latest question offering the option after the verdict.
  3. Another ticket's id: `ownerAnswer` refuses it (`isEscalationId` with the run's ticket).
- `next`/`done` against the gate check: `finished` needs design cleared, evaluator and final each `ok` or `override` and covered, and a clean tree; `done finished` calls `decide`. I found no path, with matching script copies, where they pass what `check-gate-verdicts.sh` refuses.
- Own probe (scratchpad, four cases, two final reviews that split, with and without a later spec commit): a verified "deliver" answer finishes the run when the code is what was reviewed; after a spec commit it does not finish, and `next` sends the evaluator. No question repeated without a way forward. The probe can show both outcomes (`finished` and `resume evaluator`).
- Not verified: a real form, the real transcript format and the owner's live hook (I opened nothing under `~/.claude/projects`). The live check of 2026-12-30 is recorded in `docs/form-answers.md` and reported by the caller; I did not observe it.

### Acceptance criteria

| Criterion | Evidence |
| --- | --- |
| `verify` returns the answer and four statuses | `lib/cli/verify.js`, `EXIT` in `answer-verify.cjs`; `test/answer-verify.test.js` |
| Compares with the transcript every time; anything missing is no match | `ownerForm`, `findTranscript`, `formLines`; any error becomes `mismatch` |
| Merge and PR checks use the same code, ignore `answer_source` | `check-gate-verdicts.sh` through `ownerAnswer`, which calls `verify`; `next` now uses the same function |
| Own option, own gate, own commit | `GATES`; the raise must follow the latest verdict; `covered()` compares both commits (design not compared) |
| Multi-question answer counts for its own question | `parts.filter(p => p.offered.includes(g.answer))` |
| Driver, hook-supplied, timed-out, hand-written, mismatched fail | `test/answer-gates.test.js`, `test/answer-verify.test.js`, in the suite run |
| Rebuilt stack with changed content needs a new final review | `test/scripts/stack.test.sh`, in the suite run |
| Unclear case does not pass; limits documented | no passing path found; `docs/form-answers.md` |

### Verdict: CONFIRM

No unclear case passes, no answer covers code it was not about, and each refused or stale gate has a way forward.

### Non-blocking notes

1. `lib/next/decide.js`, `outOfRounds`: when the final rounds are spent and the evaluator PASS no longer covers HEAD (seen in the probe after a spec commit), the question still offers `proceed-to-delivery`, which cannot finish the run then. After the answer `next` sends the evaluator, so it is not stuck, but the owner is asked for an answer that does not do what it says.
2. `lib/next/facts.js`, the branch with no cleared gate: when the project's script exits 1 with no `STALE` line, coverage falls back to a plain diff. With a project copy stricter than the package (version skew) `next` could say `finished` where the project's check refuses. That check still refuses the PR and merge. The fallback predates this ticket (CON-331).
