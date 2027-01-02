## 1. Reproduce

- [x] 1.1 With a scratch repository, a `gates.json` and a stand-in command (a short script that records its start and end), start `run-gate.sh` twice at once and show the two overlap today

## 2. Lock

- [x] 2.1 `core/scripts/run-gate.sh`: take a slot for a marked gate as in design D2 to D4; add a header paragraph; refresh `scripts/concertino/run-gate.sh`

## 3. Setting and instructions

- [x] 3.1 `gates.json` carries `fullRun` per gate and `fullRunLimit` (`lib/cli/render.js`); schema and validation (`config/concertino.schema.json`, `lib/config.js`)
- [x] 3.2 One sentence in the `gates` block of `lib/cli/render.js`, and one line at the auditor's spot check in `core/roles/auditor.md`: `nice -n 19`, and a waiting call is neither a pass nor a fail

- [x] 3.3 Design D5: the one sentence in `longCommandRule` (`lib/cli/render.js`)
- [x] 3.4 `docs/config-reference.md`: a `fullRunLimit` row in the top-level table, a `fullRun` row in the `gates` table, and which starts are not limited (including that a marked gate must not call another through `run-gate.sh`)

## 4. Tests

- [x] 4.1 Script tests with stand-in commands and scratch repositories only: same-moment start with limit 1 and 2, two worktrees, unmarked gate, reused pass, SIGKILL of the holder, leftover background process, TERM while waiting, lock file that cannot be opened, a commit made while a run waits (`gate.result.commit` is the new HEAD). Every wait in the tests is bounded; tests stop only processes they started
- [x] 4.2 Tests for the rendered `gates.json`, the validation, the instruction sentence and the long-command sentence in all five roles
- [x] 4.3 Run the configured test gate through `run-gate.sh`
