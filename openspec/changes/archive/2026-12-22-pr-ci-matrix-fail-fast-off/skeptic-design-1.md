## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Spawn-cwd guard: `assert-cwd.sh` returned READY on branch `bug/pr-ci-matrix-fail-fast/CON-196`. HEAD and `origin/main` are both `17c8040`; the change dir is the only untracked path.
- `.github/workflows/pr-ci.yml`: one job `test`, `matrix.node-version: [16, 22]`, no `fail-fast` key. The remaining bullet is real. `publish.yml` has no matrix.
- Run 50989278361 (1e11f9a): `test (22)` failure, `test (16)` cancelled. The reported symptom is reproduced in run history.
- Main is green on the recent completed push runs (`gh run list --workflow pr-ci.yml --branch main`). The run for HEAD was still in progress when checked.
- 02b0639 (CON-200) and 5094751 (CON-189) are ancestors of HEAD. The bounded poll is present at `test/scripts/emit-event.test.sh` before the "after cleanup" assertion. I did not run the test suite.
- AC coverage: AC1 is task 1.1; AC2 is tasks 2.1 and 2.2; AC3 is the `pr-ci` spec delta; AC4 is the PR's own CI run (design.md "Decisions"). No task goes beyond the ticket's scope.
- `openspec validate pr-ci-matrix-fail-fast-off --type change`: valid. The ADDED requirement does not collide with the existing `pr-ci` requirements.
- `ci-check-gate` spec and `ci-rollup.cjs` keep their handling of cancelled checks, as design.md's non-goals say. No script or contract change is needed.
- No placeholders or contradictions in proposal, design or tasks.

### Verdict: CONFIRM

### Non-blocking notes
- proposal.md "Impact" says the extra job is "about five minutes". Recent `test` jobs took about 10 to 12 minutes (runs 51197222680 and 51176947853). Correct the figure, including in the PR body if it is copied there.
- AC4 has no task because it can only be checked after the PR opens. Delivery must confirm that both legs are `success` on the PR.
- The spec's "never produced merely because a sibling Node version failed" covers any failing step under `fail-fast: false`; the scenario names only `npm test`, which is adequate.
- premise-validation.md says "ten consecutive pushes" for runs 50994578088 to 51197222680; that range holds nine. It does not affect the design.
