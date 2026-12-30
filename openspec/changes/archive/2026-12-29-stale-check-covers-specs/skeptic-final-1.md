## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed HEAD: 6de587ed7ce28f26efa94692abe219053fec4d58, against the live base 03f1389a774e666a8e37d944007689d74374838c.

### What I verified (with evidence)

Code read: `core/scripts/lib/spec-review.cjs`, `core/scripts/check-gate-verdicts.sh`, the diff of the README and tests, design, spec delta, tasks and the evaluation report. The rendered copies under `scripts/concertino/` differ from core only by the sync header line.

Acceptance criteria, traced on a scratch clone with a real `openspec archive` (1.10.0) of this change, plus one synthetic delta creating a new capability:

- Delta edited after the final review is STALE (AC1): exit 4, the delta and the spec it explains are named. The base script (03f1389) on the same state prints `PASS`, exit 0, so the check can fail and did not before.
- Binding spec that differs from the archived delta is STALE (AC2): one changed requirement word gives exit 4 naming `openspec/specs/verdict-sha-binding/spec.md`.
- Unedited archive is not STALE (AC3): reviewed `PASS`, archived `PASS`, new-spec Purpose filled `PASS`.
- Planning files still ignored (AC4): a `design.md` edit after the archive is `PASS`. Proposal, tasks, reports and evidence are covered in `test/spec-review.test.js`.
- Stack path: `check-stack-readiness.sh`, `merge-stack.sh` and `stack.sh` all call the same `check-gate-verdicts.sh`; the stack test case passes.

Independent replay (read only, my own script, repository history and run logs):
- Parent specs plus archived delta: 244 specs, 7 differ. The differences are Purpose text of the spec and/or requirement blocks edited in the squashed commit.
- Recorded reviewed SHAs against what merged: 98 comparisons, 0 unresolved, 2 newly stale (CON-193 and CON-261, evaluator only). In both the delta really differs between the evaluator's SHA and the merged commit, so this is not archive noise.

Tests:
- `test/spec-review.test.js` 33/33; `check-gate-verdicts.test.sh` 226/0; `merge-pr.test.sh` 320/0; `rendered-scripts-drift.test.sh` 42/0; `openspec validate stale-check-covers-specs --strict` valid.
- Full `npm test`: 5114/5114 node tests passed, but the chain exited 1 at `standalone-triage-render.test.sh` ("label: local names frontmatter labels", 29 passed, 1 failed). The failure output itself contains the string reported missing (`labels: ["Follow-up"]`), the script passes 30/0 three times alone, and this branch changes neither the test, `lib/` nor `core/roles`. It is an intermittent failure outside this change (likely `printf | grep -q` under `pipefail`; not probed). The 29 suites the chain skipped after it were then run one by one: all exit 0.

Not verified: the consuming repository replay figures in the evaluation report (871 verdicts, 34 newly stale in 20 runs).

No UI is configured; section 4 is not applicable.

### Verdict: CONFIRM

### Non-blocking notes

1. File a follow-up for the intermittent assertion in `test/scripts/standalone-triage-render.test.sh` (line 217). It can stop the `&&` chain and hide the 29 suites after it.
2. The move rule in `spec-review.cjs` only recognises a source at `<root>/changes/<name>/specs/`. A project with a non-conventional `changeDir` (for example `planning/<CHANGE_NAME>`), or an archive location outside the root, reads STALE once after archiving a change that has specs. It fails closed and a re-run clears it, but it is narrower than "a delta is `<root>/[changes/][archive/]<dir>/specs/**`".
3. `purposeAllowed` accepts a bullet list as the one paragraph of a new spec's Purpose. This is within the residual the design states.
4. The orchestrator's fold-in step rewrites deltas after the final review, so that path now reads STALE once. The design accepts this; a line in the role would save the next driver the surprise.
