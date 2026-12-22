## 1. Root cause
- [x] 1.1 Probe and confirm each of the two races (design Context); record the probe output. Report any further failing mechanism found.

## 2. Fix
- [x] 2.1 D1: `--wait-only` polls at least once.
- [x] 2.2 D2: stale-answer move-aside immediately before the append (in `append_raise`), restore on append failure; update kill-window anchors without losing coverage.
- [x] 2.3 Test: an answer written while the raise is being built is discarded and does not resolve the new escalation.

## 3. Tests
- [x] 3.1 D5: deterministic regression test per race.
- [x] 3.2 D3: old-script test waits on the condition.
- [x] 3.3 D4: condition-based waits in the escalation suites.
- [x] 3.4 Mutation proof for each changed or new test, pasted in the report.

## 4. Verify
- [x] 4.1 Targeted test files green repeatedly, and under `taskset -c 0 nice -n 19`; full `npm test` once (`nice -n 19`, at most 2 workers), with `uptime`/`free -g` pasted before each run.

## Standing Constraints
- [C1] Every test run: check `uptime` and `free -g` first (and every few minutes in long ones); `nice -n 19`, at most 2 test workers; wait while 1-min load > 10 or available memory < 8 GB. Never kill a process you did not start; never touch helio or tessera.service.
- [C2] No questions to the owner overnight: no `--await` on a real escalation; return a BLOCKER naming the question.
- [C3] Never read/search/print `.env*`, `scripts/concertino/.concertino.env`, `.claude/settings.local.json`; never dump the environment. No claude.ai session links in commits or PRs; do not change git identity.
- [C4] No change to permissions, `.claude/settings.json` or agent-guard allow/refuse behaviour.
