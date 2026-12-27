## 1. Config and gate list

- [x] 1.1 Schema, defaults and validation for `gateReuse` (`enabled`, `ignorePaths`, `env`, `versionCommand`, `maxAgeHours`) and per-gate `reuse`; tests for the default from `changeDir` and for each refused `ignorePaths` shape
- [x] 1.2 `gates.json` carries the defaulted `reuse` object and per-gate `reuse: false`; tests

## 2. Script

- [x] 2.1 `core/scripts/lib/gate-records.cjs`: key, lookup with reason, weighted pick (random source injectable by the caller in code only), status report; unit tests
- [x] 2.2 `core/scripts/run-gate.sh`: reuse or run, `--fresh`, `--spot-check`, `--status`, stored redacted log, new `gate.result` fields, `gate.reused`; the existing run-gate assertions still pass
- [x] 2.3 Script tests, each with a control showing the opposite outcome: reuse on a second call; no reuse after a code change, with an uncommitted change, an untracked file, a skip-worktree file; a commit or an uncommitted file only in an ignored folder keeps reuse, one in a neighbour with the same prefix (`openspec/changes-x`) does not; called from a subfolder, a change elsewhere in the repository stops reuse; amended message keeps reuse; changed command, folder, shard variable; failure; pass after failure, also when the failing run left files behind that were then removed; a failure with a long non-ASCII command is still found by a later call; a gate id such as `42`; interrupted run; altered, missing, linked log; other worktree; other ticket; before the last `run.start`; no `run.start`; too old; `slow`; opted-out gate; reuse disabled; old `gates.json`; gate that changes the tree; environment values and secret-named variables never appear in events or logs
- [x] 2.4 Spot check tests: draw is weighted towards cheap gates and reaches every candidate; each outcome line (PASS, FAIL, NONE, SKIPPED), including a gate that itself exits 2; both FAIL wordings, with the fallback after the key changed; a contradicted pass is no longer reused

## 3. Roles, law, dashboard, docs

- [x] 3.1 Gate block text, executor order, evaluator, skeptic (with the gate list), auditor, orchestrator, law; render tests on all three harnesses
- [x] 3.2 `gate.reused` timeline label; test
- [x] 3.3 `docs/config-reference.md` (`gates`, `gateReuse`, limits, shards, one-gate projects), `core/scripts/README.md`
- [x] 3.4 Re-render the tracked `scripts/concertino/` files through the repo's own render; add any new bash suite to `npm test`

## 4. Real run

- [x] 4.1 Executor: make `gates.json` available in the worktree as design "Measuring this ticket's own run" says, and run this ticket's gate through the new script on the committed code
- 4.2 (orchestrator, at Delivery, not an executor task) Put the `--status` table with the before/after comparison in the PR
