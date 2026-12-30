## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed HEAD ba592595a47799af10923714ce4821a08a4ea1f9 against b68e2cb43a7b6f7ea42285105c1f3616ce99f46c (resolve-review-base.sh, live).

### What I verified (with evidence)

- `assert-cwd.sh` printed `READY`. Uncommitted paths are under the change directory only (`workflow-state.md`, two evaluations, round 1's report).
- Since round 1: `332769e` and the merge `ba59259`. `git show --remerge-diff ba59259` shows no hand-resolved difference, so the merge is clean.
- Gate: `run-gate.sh CON-339 test` answered `REUSED`; its log ends `209 of 209 files passed, 0 failed, 0 not run`, exit status 0.
- Spot check, rerun for real on cores 6-8: `209 of 209 files passed ... in 650.7s`, `SPOT-CHECK PASS test`.
- `332769e` read in full. No verdict or exit status changes. `covered()` saves and restores `STALE`, so an earlier stale result is not lost, and it prints its `NOTE` only when a `STALE` line was printed, so the offer path's "empty output means covered" test still holds. New tests in `test/answer-gates.test.js:156-195` assert both notes and the refusal wording.
- Read again: `check-gate-verdicts.sh`, `answer-verify.cjs`, the judging half of `gate-verdicts.cjs`, the three callers' handling of `NOTE` lines, the orchestrator gate-question section, `docs/form-answers.md`.
- CON-361 interplay: `run-facts.cjs` skips `form-hook` answers, the merged orchestrator text keeps the "a driver ruling never passes a gate" rule, and the rendered copies of the changed scripts differ from `core/scripts/` by the generated header only.
- Not verified: a real form, the real transcript format and the owner's live hook (I opened nothing under `~/.claude/projects`). The live check before merge covers these.

### Acceptance criteria

| Criterion | Evidence |
| --- | --- |
| `verify` returns the answer and four statuses | `lib/cli/verify.js`, `EXIT` in `answer-verify.cjs`; `test/answer-verify.test.js` |
| Compares with the transcript every time; anything missing is no match | `ownerForm`, `findTranscript`, `formLines`; any error becomes `mismatch` |
| Merge and PR checks use the same code, ignore `answer_source` | every caller runs `check-gate-verdicts.sh` (`git grep`); `ownerAnswer` calls `verify` |
| Own option, own gate, own commit | `GATES` options; raise must follow the latest verdict; `covered()` compares both commits (design not compared) |
| Multi-question answer counts for its own question | `parts.filter(p => p.offered.includes(g.answer))` |
| Driver, hook-supplied, timed-out, hand-written, mismatched fail | `test/answer-gates.test.js`, `test/answer-verify.test.js`, in the suite run |
| Rebuilt stack with changed content needs a new final review | `test/scripts/stack.test.sh` final section |
| Unclear case does not pass; limits documented | no passing path found; docs "What this proves, and what it does not" |

Round 1's notes: 1 (wrong way-out row and `FAIL` text), 2 (taking an answer back) and 3 (read `notes`) are addressed. 4 is unchanged and clears no gate.

### Verdict: CONFIRM

No unclear case passes, no answer covers code it was not about, and each refused or stale gate has a stated way out.

### Non-blocking notes

1. `check-gate-verdicts.sh` `covered()`: with `BASE` = `-` (fetch failed), HEAD past the reviewed commit and an owner override, the new `NOTE` says to run the gate again, though restoring the fetch and repeating the check can be enough. The `STALE ... could not fetch the base branch` line above it names the real cause. It refuses, so nothing passes wrongly; wording only, read from the code and not probed.
2. `core/scripts/check-merge-readiness.sh:67-69` (comment, untouched by this branch) still says an owner's answer never clears the evaluator gate. That is no longer true.
