## Evaluation Report — Cycle 1 (evaluation-1.md)

Reviewed commit: c4c472afc33f9626bb02b71aa1e0618c14027026 against origin/main a9431f5a18c99bf4510f879a2b68a2c5ebb59b4b.

### Phase 1: Spec Review — FAIL
Issues:
- The spec delta requirement "A stale server that cannot safely be stopped fails the run ... start nothing" (and design 4, "No second server is started") does not hold on a second run after a "did not stop" FAIL. See change request 1.
- The spec delta requirement "signalling only those it can attribute to this run" depends on a listener identity that is recorded without any attribution. See change request 2.
- AC1 is met only with the documented qualification (start command must build from current source). It is stated in the script header and README; the PR body must carry it too.
- AC2, AC3, AC4: met. All tasks are marked done and match the diff. No scope creep. `.claude/settings.json` and the agent guard are untouched. Constraints C1 and C2 honored by this review.

### Phase 2: Code Review — FAIL
Gates (run by the evaluator in WORKTREE_PATH, nice -n 19, node tests with `--test-concurrency=2`, each command of the `npm test` chain in turn): all passed. `node --test`: 4770 pass, 0 fail. All shell suites PASS, including start-servers, start-servers-freshness, stop-servers, now-ms and rendered-scripts-drift. The start-servers.test.sh flake did not occur in this run.

Mutation proof reproduced: with the fingerprint comparison replaced by `false` in a scratch copy, the freshness suite reports 41 passed, 9 failed (including "code changed: backend serves the new code"). The worktree stayed clean.

Rendered copies differ from core only by the sync header.

set -e / pipefail: no defect found. `clear_label` runs in an `if !` condition, so errexit is off inside it, and it returns its status explicitly. `code_fingerprint` checks each step explicitly.

Issues: the two below. Both were found by reading the code. A hermetic reproduction was attempted and refused by a PreToolUse hook (a probe script that combined `kill` with a `/proc/<pid>/stat` read was taken for a parent-pid lookup). It was not retried in another shape, so neither finding is confirmed by a run.

### Phase 3: UI Review — N/A
No UI review configured. No dev server was started and no start-servers.sh or stop-servers.sh was run against the worktree config or a real port; they ran only inside the hermetic suites.

### Overall: FAIL

### Change Requests
1. `core/scripts/start-servers.sh` lines 249-270 (`clear_label`): the "did not stop" state is lost when the group leader has exited and only other members of its group survive (for example a wrapper shell or npm that exits on TERM while the server it started is still booting or slow to exit, and holds no port yet).
   - Run A: `still_running "$launcher_pid"` is true through the group match, the script FAILs and writes the dead leader's pid back to the pidfile "so the next run checks again".
   - Run B: `proc_identity` of the dead pid is empty, so `record_matches_pid "$rec" launcher` is false; `pid_in_worktree` also fails (no `/proc/<pid>`). Line 256 deletes the pidfile as "a recycled pid", the port is free, and a second server is launched beside the old one, which can then bind first and be reported and recorded as fresh.
   - Fix: when the pidfile pid equals the pid in the record's `launcher=` line and `still_running "$pid"` is true although the leader is gone, keep the pidfile and return 1 with STALE_REASON (no signal is needed; `is_safe_target` would refuse the dead pid anyway). Add a case to `start-servers-freshness.test.sh` with a leader that exits on TERM and a child that ignores it, running the script twice after the first failed launch and asserting nothing is launched either time. The existing "will not stop" case covers only a single-process server where the leader itself survives.
2. `core/scripts/start-servers.sh` line 318 (`launch_server`): whatever single process listens on the health port after the health wait is recorded as `listener=`, and line 246 later treats a record match as ownership, enough to pass the port to `stop-servers.sh`. If a process from outside this run binds the port during the launch window (up to the health timeout, 300s for a backend) our server fails to bind, the foreign one answers health and is recorded. If it later stops passing the health check, the CON-165 check is skipped (it runs only for healthy servers) and `clear_label` signals it.
   - Fix: record the listener only when it is attributable at launch time, that is `pid_in_worktree "$pid"` or its process group equals the launched pid; otherwise leave `listener=` empty (or, better, FAIL the launch as the CON-165 mismatch does). Add a test where the start command never binds and a fake from a scratch directory outside the worktree takes the port during the wait, then fails health on the next run: it must stay alive and the run must FAIL.

### Non-blocking Suggestions
- If both labels are configured with health URLs on the same port, the second label finds no record of its own and would now stop the server the first label just started. Previously it was reused. Worth a line in the README if such a configuration is plausible.
