## Evaluation Report — Cycle 2 (evaluation-2.md)

Reviewed commit: 92691ba908683afed1dd255bc4ebee4e8c05c6ec against origin/main a9431f5a18c99bf4510f879a2b68a2c5ebb59b4b.

### Phase 1: Spec Review — PASS
Issues: none blocking.
- Change request 1 (surviving group members lost on the next run): fixed. `launchpid=` is recorded and `clear_label` keeps the pidfile while the leaderless group has members. Nothing is signalled by group on that path.
- Change request 2 (unattributed listener recorded): fixed. A listener is named only when its cwd is under the worktree or its process group is the launched pid; a demonstrably foreign one fails the launch and is not recorded.
- The shared-port suggestion is implemented, and design.md and the spec delta describe all three behaviours.
- AC1 to AC4 are met, AC1 with the documented qualification, which the PR body must carry.
- `.claude/` and `scripts/concertino/lib` are not in the diff against the base.

### Phase 2: Code Review — PASS
Gates (run by the evaluator, nice -n 19, node tests with `--test-concurrency=2`, each command of the `npm test` chain in turn): all PASS. `node --test`: 4770 pass, 0 fail. All shell suites pass, including `watchdog.test.sh` and `start-servers.test.sh`; neither flake was seen.

New tests can fail: the cycle 2 freshness suite run against the cycle 1 script (scratch copy) reports 54 passed, 13 failed, covering the surviving-child, port-taken-during-launch (including "foreign listener not signalled") and shared-port cases. This confirms by a run both findings that cycle 1 reached by reading the code.

Signalling paths: a port is passed to `stop-servers.sh` only when every listener on it matches an attributable record or has its cwd under the worktree. The leaderless-group path signals nothing. No set -e/pipefail defect found.

Rendered copies differ from core only by the sync header. The worktree was clean after the runs.

### Phase 3: UI Review — N/A
No UI review configured. start-servers.sh and stop-servers.sh ran only inside the hermetic suites.

### Overall: PASS

### Non-blocking Suggestions
- In the leaderless-group case the FAIL message reads "the earlier server (pid N) did not stop" and pid N no longer exists. Naming it as process group N would make "stop it by hand" actionable.
- A health port held by a user-owned process outside the worktree that is not in the launched group (a rootless container port forwarder, or a server that daemonizes and changes directory) now fails on the first launch. Before this change the first launch passed and only a later reuse failed the cwd check. Worth a sentence in the PR body.
- In the shared-port case, if the second label's health check is not passing it launches without `clear_label`, so a leftover of that label from an earlier run would have its pidfile overwritten. This matches the behaviour before the ticket and is narrow.
