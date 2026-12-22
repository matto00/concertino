## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Spawn location: `assert-cwd.sh` printed `READY ambient=/home/matt/Development/concertino branch=bug/stale-server-reuse-freshness/CON-155`.
- Base: `git rev-parse HEAD origin/main` both `a9431f5a18c99bf4510f879a2b68a2c5ebb59b4b`. The only worktree change is the untracked change directory.
- Premise holds: `scripts/concertino/start-servers.sh` reuses on a passing health probe plus the CON-165 cwd check, and logs `already healthy ... reusing`. Nothing checks freshness.
- Read: ticket.md, proposal.md, design.md, tasks.md, the spec delta, the existing `dev-server-process-identity` spec, `stop-servers.sh`, `lib/git-child-env.sh`, `start-servers.test.sh`, the reuse block of `now-ms.test.sh`, `.gitignore`.
- No tests or servers were run (design gate). No process was signalled.

The overall shape is sound: a code fingerprint plus a launch record, restart through `stop-servers.sh` when ownership is shown, FAIL otherwise, the CON-165 foreign-cwd FAIL unchanged, and the frontend treated the same way. No planned change touches permissions, settings or the agent guard. Three points need to be fixed in the artifacts.

### Verdict: REFUTE

### Change Requests
1. **AC1 is left partly uncovered, and the stated reason is wrong** (design.md "Non-Goals"). AC1 reads "does not reuse a running backend whose binary predates the current build output". Take a start command that serves a prebuilt, git-ignored artifact (for example `java -jar target/app.jar`): edit source; run the script before rebuilding (it launches the old artifact and records the NEW source fingerprint); rebuild; run again. The fingerprint is unchanged, so the server is reused although its binary predates the build output. The non-goal says "restarting cannot fix that", but in this sequence a restart would fix it. Either close the gap, or state it as a known limitation of AC1 with this sequence and a correct reason (a project-agnostic script does not know where build output lives, and the start command must build from the current source). The limitation must then also appear in the consumer-facing text (task 3.1: `core/scripts/README.md` and/or the script header) and in the PR body, so that it is not reported as AC1 fully met.
2. **Which port is handed to `stop-servers.sh` is not specified** (design.md Decision 4). Ownership is checked on the listeners of the health URL's local port, but `stop-servers.sh` takes `DEV_PORT` and `BACKEND_PORT` and signals EVERY listener on each non-zero one (step 2, no cwd or record check), and SIGKILLs them at the deadline (step 3). The two can differ (a health URL with a literal or separate port; the existing tests pass `0 0`). "The port is handed to the stop step" can be read as "pass this label's positional port", which would signal listeners that were never checked. State that the only non-zero port ever passed is a port whose listeners were all checked as owned in this run (the health URL's local port), that the other argument is `0`, and what happens for a portless or non-local URL (both `0`). Add this to the task 2.3 tests: a foreign listener on the label's positional port, different from the health port, is not signalled.
3. **The configuration hash can miss a port change** (design.md Decision 2). "A hash of start command, cwd and health URL" does not say whether the command is hashed before or after expansion, and the script exports `DEV_PORT` and `BACKEND_PORT` to the server, which may use them through its environment (a backend's CORS origin using `DEV_PORT`, a frontend proxy using `BACKEND_PORT`) without either appearing in that label's health URL. Include `DEV_PORT` and `BACKEND_PORT` in the hash.

### Non-blocking notes
- `test/scripts/now-ms.test.sh` (the "reuse branch" block) also hand-starts a listener and counts `already healthy`. Task 2.4 covers it in words; do not miss it, since it is outside `start-servers.test.sh` and uses stubbed clocks.
- Decision 1: clean up the temporary index and object directory with a trap, since they hold blobs of untracked files.
- Decision 2: "both empty counts as equal" also applies when several pids share the port (multi-worker servers), where reuse then rests on fingerprint and config only. Worth saying so, and the log note should say the listener could not be identified (already planned).
- `CONCERTINO_ENV_FILES` are git-ignored, so an edited env file still reuses the server. This is a declared non-goal; mention it with the limitation in change request 1.
