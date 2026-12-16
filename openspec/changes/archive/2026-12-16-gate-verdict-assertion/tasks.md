# Tasks

## Standing Constraints

- [C1] Red first: each new refusal is shown failing before the fix (raw output committed), and has a mutation that makes its test fail.
- [C2] Tests stub `gh`; no real PR is opened, merged, closed or commented on. Git is real, in scratch repos. One test process at a time, under `nice -n 19`.
- [C3] Never read or print an env file, `.concertino.env` or an environment dump. No pkill, pgrep or killall. Quoted heredocs only.
- [C4] Nothing is written outside the worktree and the scratch directory. The recorded runs of both repos are read only.

## 1. Red first

- [x] 1.1 Failing cases against the unchanged scripts, raw output in `evidence/red.txt`, committed before any fix: `assert-phase.sh delivery`, `check-pr-mergeable.sh` and `check-merge-readiness.sh` on a log with only `run.start`; readiness with no design verdict (HEL-1139), with a design CONFIRM as the only skeptic verdict, with verdicts only from before the last `run.start`, with a missing report, with `proceed-to-delivery` and no final verdict

## 2. Scripts

- [x] 2.1 `check-gate-verdicts.sh` (D1 to D4); the stale comparison moves there
- [x] 2.2 Callers: `assert-phase.sh delivery`, `check-pr-mergeable.sh`, `check-merge-readiness.sh`; the old condition 3 code is removed (D1)
- [x] 2.3 Tracked copies in `scripts/concertino/` refreshed, and any list of rendered scripts or tests that names each script

## 3. Text

- [x] 3.1 Role text for skeptic, evaluator, orchestrator, auditor, executor (D4 to D7)
- [x] 3.2 `core/scripts/README.md`, script headers, `docs/` and `adapters/` passages that describe the conditions; the limits of D3, D6 and Risks stated there

## 4. Proof

- [x] 4.1 `test/scripts/check-gate-verdicts.test.sh`, added to the chain in `package.json`; caller cases in the existing suites; the structural test (D8)
- [x] 4.2 Mutations, raw output in `evidence/mutations.txt`
- [x] 4.3 History check over both repos, script and raw result in `evidence/` (D8), with a judgement for each refused run
- [x] 4.4 Full `npm test` (split if needed), raw result in `evidence/full-suite.txt`, and `openspec validate gate-verdict-assertion --type change`
