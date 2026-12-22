# CON-320: Escalation wait tests fail on main: --await and --wait-only by-id tests time out on CI

## Description

Main is red on 1e11f9a (CON-315 merge), and PR #161 (a settings.json-only change) fails the same way. Three runs on 2026-12-22:

* main run 50989278361, attempt 1: `FAIL --await exit 0 when answered` and `FAIL --await prints the answer` (test (22)); test (16) was cancelled.
* main run 50989278361, attempt 2 (rerun of failed jobs): `not ok 1958 - old script: --wait-only on the latest raise keeps waiting while an older one is answered by id`.
* PR #161 run 50990681844, attempt 1: `test/answer-targets-old-render.test.js` subtest 6, the same `--wait-only` test (`2 == 0`).

PR #160's own CI passed both jobs, so this is timing-dependent, not deterministic. Same class as CON-200 and CON-201: a wait racing emit-event.sh's poll period.

## Acceptance Criteria

- The waits are condition-based rather than fixed sleeps.
- Each test still fails when its wait is defeated (mutation).
- Main is green on several consecutive runs, including under `taskset -c 0`.

## Owner constraints (overnight, binding)

- RESOURCES: 6-core/12-thread desktop already running three CPU-bound helio delivery lanes. Before every test run, and every few minutes during long ones, check `uptime` and `free -g`. Run ALL tests under `nice -n 19` with at most 2 parallel test workers (e.g. `nice -n 19 node --test --test-concurrency=2 ...`; run single targeted test files where possible rather than the whole `npm test`). If 1-minute load average is above 10 or available memory is under 8 GB, pause and poll until it drops before starting more test work. Never kill a process you did not start; never touch helio's worktrees, DB, ports or dev servers; never stop or restart tessera.service. For the "taskset -c 0" check, `taskset -c 0 nice -n 19 ...` is fine.
- MERGE: merge only on green CI, via the normal one-shot merge path with `--match-head-commit`, never `--auto`. If the change widens permissions, touches `.claude/settings.json`, or changes what the agent guard allows/refuses, do NOT merge -- leave the PR open for the owner and report it. After merge, confirm main's push run is green; the PR CI workflow on main may be re-run (`gh run rerun`) up to 2 more times to show consecutive greens; report run ids.
- NO QUESTIONS OVERNIGHT: the owner is asleep. If you would need an owner decision or exhaust a budget, do not block on `--await`; record the question in workflow-state.md and the ticket, park it, and return a BLOCKER payload naming the question.
- Git identity is already set; do not change it. No claude.ai session links in commits or PRs. Never read, search or print `.env`, `.env.*`, `scripts/concertino/.concertino.env`, or `.claude/settings.local.json`; never dump the environment.
