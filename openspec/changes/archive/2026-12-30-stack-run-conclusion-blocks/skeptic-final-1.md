## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit: `8b0add4d39476f723bf5b85fb4730dab9ff6d456`, base `e525fc82aabba0f19818b60f75fbdbcf2ca174f6` (resolve-review-base.sh).

### What I verified (with evidence)

Gates
- `run-gate.sh CON-366 test` answered `REUSED` (commit `cc323eb`). `git diff --stat cc323eb..HEAD` shows only `tasks.md`.
- `run-gate.sh --spot-check CON-366` ran `npm test` fresh: 197 of 197 files passed, 0 failed, 0 not run, `SPOT-CHECK PASS test`.
- `openspec validate stack-run-conclusion-blocks --strict`: valid.

Acceptance criteria
- AC1 (a failed, cancelled or timed-out run blocks unless a newer run of the same workflow really ran and passed): `dropSuperseded` in `core/scripts/lib/ci-rollup.cjs`, the final `workflow_runs.forEach` with `clearable` and `redoneBy`. A clearing run must be newer, same workflow and event, completed as success, have a successful check, and have run again every check that ran. My own differential fuzz (600,000 random inputs, base module against head, with an independently written oracle of this rule): 14,149 PASS verdicts at head, 0 that the base did not also pass, 0 with a running run or a bad run that lacks a qualifying newer one. Positive control: the same oracle reports 23,349 violations when the base module stands in as the new one.
- AC2 (skipped plus successful): on a scratch copy with `allRan: didRun` in place of `allRan: n.allRan && didRun`, `test/ci-rollup.test.js` gives 75 pass, 1 fail, the new test. At head 76 pass.
- AC3 (comments): step 4 of `check-stack-readiness.sh`, the stack-argument comment in `lib/ci-gate.sh` and the comment above `dropSuperseded` match the code as read.
- Regression tests: the same test file against the base module gives 66 pass, 10 fail. Case C13 of `merge-stack.test.sh` covers the end-to-end refusal and the clearing.

Must-nots and constraints
- Single-PR merges: `dropSuperseded` runs only when `opts.runs` is set; `--runs` is passed by `lib/ci-gate.sh` only with `superseded`, whose only caller is `check-stack-readiness.sh:94` (`git grep`). The `ci-gate.sh` diff is a comment.
- CON-358: the check-entry filter is the same predicate after the `ranAgainIn` refactor; the earlier tests are unchanged in the diff and pass.
- Stack merging stays off: no config file is in the diff.
- Rendered copies under `scripts/concertino/` differ from `core/scripts/` only by the sync header line.

UI: none configured.

### Verdict: CONFIRM

### Non-blocking notes
1. Before stacks are switched on: the rule refuses more than the older one where linking cancels a full run on a lower PR and the newer light run skips a job that had already succeeded in the cancelled run. The way out is to re-run the cancelled run. The docs state it; it has not been tried against GitHub.
2. A run holding one name both skipped and successful can never be matched by an identical newer run, so its bad end clears only by re-running it. It only refuses more.
3. `docs/ticket-stacks.md`, bullet "A cancelled older `ci-complete`": one line is much longer than the rest.
4. `evaluation-1.md` is still untracked in the worktree.
