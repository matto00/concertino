## Context

`start_one` in `core/scripts/start-servers.sh` probes health; on success it runs the CON-165 cwd check and reuses. Concertino is project-agnostic: it does not know where a project's build output lives, and a server started by `sbt run` or Vite has no fingerprint endpoint.

## Goals / Non-Goals

**Goals:** never report reuse for a server not provably started from the current code; name the check; restart when safe, fail loudly when not; cover backend and frontend with one path.

**Non-Goals:** detecting changes to git-ignored inputs (env files including `CONCERTINO_ENV_FILES`, dependencies, build output) or uncommitted content inside submodules. No new config keys.

**Known limitation of acceptance criterion 1.** The freshness check is on the code, not on build output: a project-agnostic script does not know where a project's build output lives, so the start command must build from the current source (`sbt run` does). With a start command that serves a prebuilt git-ignored artifact (`java -jar target/app.jar`): edit source, run the script before rebuilding (it launches the old artifact and records the new fingerprint), rebuild, run again; the fingerprint is unchanged and the old binary is reused. A restart would have fixed it. This must be stated in `core/scripts/README.md`, the script header and the PR body, and AC1 must not be reported as met without this qualification.

## Decisions

### 1. Freshness = code fingerprint recorded at launch
The fingerprint is a git tree id of the worktree content (tracked plus untracked non-ignored files), computed **before** the server is launched, so an edit made during start-up reads as stale next time. It must be stable across committing identical content. It excludes `openspec/changes/` (planning and review reports, which change between reviewers) and `.concertino-*` (the server logs the script writes itself). It must not modify the worktree's index or leave objects in the repository: use a temporary index and a temporary object directory with the real one as alternate, both removed by a trap (they hold blobs of untracked files). `git_child` unsets every `GIT_*` variable, so these variables are set inside the script's own subshell after the same unsetting. If it cannot be computed (not a git worktree, any git error), the server is never reused.

Alternatives: build-output mtime vs. process start time (needs a per-project output path, and a new config key that every consumer must set correctly, or the check is silently absent); a server-reported fingerprint (needs product changes in every consumer). Over-restarting on an unrelated file change is the accepted cost.

### 2. Launch record
`<PID_DIR>/<label>.launch`, beside the existing pidfile: fingerprint; a hash of the unexpanded start command, cwd, resolved health URL, `DEV_PORT` and `BACKEND_PORT` (a server may read either port from its environment); launcher identity (`pid` and process start time, from `/proc/<pid>/stat`, else `ps -o lstart=`); listener identity (same form, for the single pid listening on the health URL's local port once healthy). A listener is named only when it is shown to be this run's: its cwd resolves under `WORKTREE_PATH`, or its process group is the launched pid's. If it is demonstrably neither (cwd readable and elsewhere), something else took the port while ours was starting: the launch FAILs, as for a CON-165 mismatch, and nothing is recorded or signalled. If it cannot be determined (cwd unreadable, no pid, several pids) the field is empty. The reuse check applies the same rule to the current listener, so an unattributable one compares equal to an empty record. The launched pid is recorded on its own (`launchpid=`) as well as in the launcher identity. The launcher identity is written right after launch; the fingerprint and listener only after the health wait succeeds, so a failed start is never reusable. Start time guards against pid reuse.

### 3. Reuse rule
The CON-165 foreign-cwd check stays first and unchanged: a foreign process is a hard FAIL and is never signalled. Then reuse only if the record exists, its fingerprint and config hash equal the current ones, and its listener identity equals the current listener identity (both empty counts as equal: a non-local or portless URL, a container proxy, or several pids sharing the port, where only the fingerprint and config hash can be checked). The note reads e.g. `note: backend reusing <url>: launch record matches (code fingerprint <short>, listener pid <n>)`, or says the listener could not be identified. The words "already healthy" alone never appear.

Two labels may share one port. When an earlier label in the same invocation has started or verified the port, the later one does not compare records or clear anything: healthy means reuse, with a log line naming the earlier label; not healthy means it launches its own command and waits, as before. Without this the second label would stop the server the first had just started.

### 4. Restart or fail
When reuse is refused, or when nothing is healthy but something is left over (an earlier launch still booting, a hung listener), clear the label before launching:
- A listener is **owned** if its identity equals the record's listener, or its cwd resolves under `WORKTREE_PATH`. The only non-zero port ever passed to `stop-servers.sh` (which signals **every** listener on each non-zero port it is given) is the health URL's local port, and only when every listener on it was checked as owned in this run. The other port argument is always `0`; for a portless or non-local health URL both are `0`. The script's positional `DEV_PORT`/`BACKEND_PORT` are never passed through.
- A pidfile is honoured only if its pid matches the record's launcher identity or has a cwd under `WORKTREE_PATH`; otherwise it is deleted unsignalled (recycled pid). One exception: if the pid equals the record's `launchpid`, no process has that pid, and its process group still has members, the launched leader has exited and left part of the server behind (a wrapper or `npm`). A pid cannot be reused while its group exists, so the pidfile is kept and, unless stopping the port listener also ends the group, the script FAILs on this run and every later one. The survivors are not signalled by group.
- After stopping, the script waits for the launched process group to exit (`CONCERTINO_STOP_TIMEOUT`); a server still booting holds no port, so a free port proves nothing about it.
- Stopping is done by `stop-servers.sh` (its safety rules: never pid 1, ancestors, other users, `systemd`, never a parent), limited to this label by `CONCERTINO_STOP_LABELS` (default `backend frontend`), with port `0` when the port must not be touched. Its stdout goes to stderr so the `READY` contract is unchanged.
- If a listener is still on the port that is not owned, or health still answers afterwards, or stopping failed: `FAIL <label> stale server at <url> ...` naming the reason and the remedy, a failing `gate.result`, exit non-zero. No second server is started.

Why before every launch: without it, a still-booting old server can answer the health wait of the new launch and be reported as fresh.

### 5. Frontend
Same path, same rule. Vite's HMR would pick up most source edits, but not config, dependency or env changes, and CON-275 records stale HMR producing false console errors. Measuring which edits HMR covers would not remove the need for a check, and a restart costs seconds, so no exemption is made and no claim about HMR is relied on.

### 6. Tests are hermetic
Fake servers are small `node` listeners started by the test (by the script's start command, or directly), on scratch-repo throwaway ports, and cleaned up by recorded pid. The stale case: the fake reads a version file at boot and serves it; after the file changes, a second run must restart and serve the new version. Mutation proof: with the fingerprint comparison disabled in a scratch copy, that assertion goes red.

## Gate-Chain Implications Checklist

Not applicable: no `.husky/**` file or script it invokes is touched.

## Risks / Trade-offs

- A server started by hand or by the previous script version has no record, so it is restarted once if owned, else FAIL.
- A start command whose leader exits but leaves a non-listening helper in its process group makes the next restart FAIL until the helper is stopped. Loud, and preferred over launching a second server.
- Unignored files written by tests or UI review cause a restart. Safe; costs start-up time.
- A backend whose listener is a root-owned container proxy cannot be stopped: after a code change the script FAILs and a human or the project's own teardown must stop it. Before, it silently reused.
- If the listener process is replaced on its own (a watch-mode re-fork), identity differs and the server is restarted.
