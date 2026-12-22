## 1. Implementation

- [x] 1.1 `core/scripts/start-servers.sh`: code fingerprint (design 1) and launch record (design 2)
- [x] 1.2 Reuse rule and named log line (design 3), keeping the CON-165 foreign-cwd FAIL unchanged
- [x] 1.3 Clear-before-launch, restart or FAIL (design 4); update the script header comment
- [x] 1.4 `core/scripts/stop-servers.sh`: `CONCERTINO_STOP_LABELS` scoping, default unchanged

## 2. Tests (hermetic fakes only)

- [x] 2.1 Stale server after a code change is restarted and serves the new code (frontend and backend)
- [x] 2.2 Unchanged code reuses the same pid and names the check; committing identical content and editing `openspec/changes/` still reuse
- [x] 2.3 No record, changed config, and unstoppable stale server (FAIL, nothing launched, `gate.result` fail); foreign process never signalled; recycled pidfile not signalled; other label left running; a foreign listener on the label's positional port (different from the health port) is not signalled; a `DEV_PORT`/`BACKEND_PORT` change restarts
- [x] 2.4 Update existing reuse tests that hand-start a listener (in `start-servers.test.sh` and the reuse block of `now-ms.test.sh`); `stop-servers` label test
- [x] 2.5 Mutation proof: disable the fingerprint comparison in a scratch copy, record the red output in the executor report

## 3. Docs and rendered copies

- [x] 3.1 `core/scripts/README.md` and `core/roles/evaluator.md` wording ("reusing a server already healthy"); state the AC1 limitation from design.md (start command must build from current source; git-ignored inputs not detected) in the README and the script header
- [x] 3.2 Update committed rendered copies the way this repo's drift tests require; do not touch `.claude/settings.json` or agent-guard rules

## Standing Constraints

- [C1] Run tests only under `nice -n 19` with at most 2 test workers, after checking `uptime` and `free -g` (wait while 1-min load > 10 or available < 8 GB).
- [C2] Never run start-servers.sh or stop-servers.sh against helio or its ports, or any real JVM/sbt/npm dev server; never signal a process you did not start.
