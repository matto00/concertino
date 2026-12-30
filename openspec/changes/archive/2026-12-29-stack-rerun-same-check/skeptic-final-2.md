## Skeptic Report — final gate (round 2, skeptic-final-2.md)

Reviewed commit 304aa587b2aea63db29eee4c5c846ee8c1bbba54 against base 09e5ee74964de43e82cda4df0bd8309b8ecc07b6 (resolved live).

### What I verified (with evidence)
- Spawn-cwd guard: `assert-cwd.sh` answered READY on the ticket branch.
- Since the last final review (`fce30df..HEAD`): only `test/ci-rollup.test.js` (two added tests), `changed-files.md`, `evaluation-1.md`, `skeptic-final-1.md`. `core/` and `scripts/` are unchanged.
- Diff scope against the base: `ci-rollup.cjs` (core and rendered copy), `test/ci-rollup.test.js`, the two run stubs, `docs/ticket-stacks.md`, the change dir. The rendered copy is core plus its one sync header line. No added line holds a local path or private data (pattern search of the added lines).
- Full suite, `taskset -c 0,1 nice -n 19 npm test`: exit 0; node tests 5051 run, 5051 pass, 0 fail; 4 shell result lines, 278 passed, 0 failed. `openspec validate --strict`: valid.
- AC1 and AC2: the ticket's three required-check settings on its reproduction: old stack verdict PASS, PASS, UNSETTLED; new FAIL, FAIL, FAIL; single-PR path FAIL for all three. Cancelled older runs get no exception (design D4).
- Nothing refused before passes now: 150000 random stack inputs, old module against new: 0 cases where new is PASS and old is not; 3178 where old passed and new does not. An independent check over the 5372 new PASSes (each non-success entry answered by a later same-name success of the same workflow and event, one attempt, no run unfinished) found 0 violations. Positive control: the same check found 2333 on the old module's PASSes.
- Recorded rollups (probe PRs 1, 2, 6, 12; `run_attempt` and `head_sha` filled in where the recordings lack them): old and new both PASS.
- Tests can fail: 17 one-line mutants of the new conditions on a scratch copy (baseline 64 of 64 pass); 16 caught, including both survivors of round 1. One survives, below.
- Single-PR path: `dropSuperseded` is reached only when `opts.runs` is given.

### Verdict: CONFIRM

The code at HEAD does what the ticket and design say. I found no input where it passes and should not.

### Non-blocking notes
1. (fold in, recommended) One ordering of "none skipped" is unpinned. Changing `allRan: n.allRan && didRun` to `allRan: didRun` leaves all 64 tests green and is a false pass: older run has A FAILURE, newer run has A SKIPPED then A SUCCESS (in that order). HEAD answers FAIL (correct), the mutant answers PASS. One test with that order closes it.
2. (fold in or discard) Still open: the header comments in `core/scripts/check-stack-readiness.sh:18` and `core/scripts/lib/ci-gate.sh:16` say superseded runs do not count, which is broader than the rule.
3. (standalone or discard) A superseded run that concluded `failure` while its visible checks all succeeded is not added back. The base module behaves the same way.
4. (discard unless editing the docs anyway) "A check without a name is never ignored" in `docs/ticket-stacks.md` applies to failed, cancelled and running checks; a successful one of an older run is ignored, as the bullet above it says.
