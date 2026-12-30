## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed commit fce30df52a15f9ef2418f62cd50c5387b215f2be against base 09e5ee74964de43e82cda4df0bd8309b8ecc07b6 (resolved live).

### What I verified (with evidence)
- Spawn-cwd guard: `assert-cwd.sh` answered READY on the ticket branch.
- Diff scope: `ci-rollup.cjs` (core and rendered copy), `test/ci-rollup.test.js`, the two `actions/runs` stubs, `docs/ticket-stacks.md`, the change dir. No gate script or config changed. The rendered copy equals core plus its one sync header line.
- Full suite, `taskset -c 0,1 nice -n 19 npm test`: exit 0; node tests 5049 run, 5049 pass, 0 fail. `openspec validate --strict`: valid.
- AC1: `ranAgain` needs a higher run id, the same workflow and event key (the head is checked per run), the same non-empty name, at least as many entries, none skipped or neutral. Cancelled older runs: design D4, no exception for entries.
- AC2: the ticket's three rows FAIL on the stack path and on the single-PR path; failed-then-passed PASSes (tests in `test/ci-rollup.test.js`).
- AC3: the new tests against the base module: 62 run, 48 pass, 14 fail. Against HEAD: 62 pass.
- AC4: see diff scope.
- Single-PR path: `dropSuperseded` is called only when `opts.runs` is given, and `judge` is otherwise unchanged.
- Nothing refused before passes now: 600000 random stack inputs, old module against new: 0 cases where new is PASS and old is not; 1545 where old passed and new refuses. An independent check over every new PASS (each bad entry answered by a later same-name success of the same workflow and event, one attempt, no run unfinished) found 0 violations. Positive control: the same check run on the old module found 260.
- Recorded rollups (probe PRs 1, 2, 6, 12; `run_attempt` added, the recordings lack it): old and new give the same stack verdict (PASS), so the normal linking case is still hidden.
- `run_attempt` reaches the module: `ci-gate.sh` passes the raw `actions/runs` answer.
- Mutants of the new conditions, in a scratch copy of HEAD: 10 of 12 caught. The two survivors are below.

### Verdict: CONFIRM

The code at HEAD does what the ticket and design say. I found no input where it passes and should not.

### Non-blocking notes
1. (fold in, recommended) No test pins the "higher run id" part of D2. Changing `other > id` to `other !== id` in `ranAgain` leaves all 62 tests green, and that change is a false pass: run 1 has A SUCCESS, run 2 has A FAILURE, run 3 skips A and passes B, no required checks. HEAD answers FAIL (correct), the mutant answers PASS. A test with these three runs expecting FAIL closes it. The same input PASSes on the base module.
2. (fold in or discard) The `neutral` half of `if (kind === 'success' || kind === 'neutral') return false;` is also unpinned. Removing it only refuses more (already noted by the evaluator).
3. (fold in or discard) The comments at `core/scripts/check-stack-readiness.sh:18` and `core/scripts/lib/ci-gate.sh:16` still say superseded runs do not count, which is now broader than the rule.
4. (standalone or discard) A superseded run that concluded `failure` while its visible checks all succeeded is not added back. The base module behaved the same way; noted at the design gate.
