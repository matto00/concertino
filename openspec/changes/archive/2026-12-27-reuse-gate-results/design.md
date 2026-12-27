## Context

`run-gate.sh <TICKET> <gate-id>` (CON-234) is already the only way the executor and evaluator run a configured gate, and it emits one `gate.result`. It keeps no log and nothing that identifies the code. The skeptic's text says "re-run the gates" without naming them. An interim script in helio (`gate-run.sh`) records passes by a hash of `HEAD`.

## Goals / Non-Goals

**Goals:** a gate runs once per version of the code in a run; a reviewer relies on a script's record it can open, never on another agent's words; reuse is counted.

**Non-Goals:** reusing review verdicts; any change to `check-gate-verdicts.sh`, `check-merge-readiness.sh`, permissions or the agent guard; reuse in CI; protection against an agent that deliberately forges files as the same user (decision 7 says what is caught).

**Selection criterion:** reuse only when nothing the script can see could have changed the result; when unsure, run the gate.

## Decisions

1. **One call, and the script decides.** `run-gate.sh <T> <id>` either reuses or runs, so no role has to judge and the rendered gate list does not change shape. Options come first: `--fresh <T> <id>` always runs; `--spot-check <T>` and `--status <T>` are below. All judgement (key, lookup, pick, report) is in `lib/gate-records.cjs`; the shell keeps running the command as today.

2. **The record is the `gate.result` event**, not a second file that could disagree with it. Added fields: `key`, `command` (bounded, see below), `exit_code`, `commit` (full id of HEAD, for people; never compared), `log`, `log_sha256`, `worktree`, and when they apply `after_failure=true`, `interrupted=true`, `spot_check=true`. Existing fields keep their meaning. If the event was not written, there is no record, so no reuse. An event line is limited to 4000 bytes, and an over-long one is logged without its fields, so `command` is cut to at most 1200 bytes as encoded in JSON. When the emit still reports that the fields were lost, the script emits once more with only `ticket`, `gate`, `status`, `duration_ms`, `exit_code` and `key`: a failure must never vanish, and such a pass has no log and is not reusable. If that also fails it says so on stderr. A reuse is a separate `gate.reused` event (`gate`, `key`, `log`, `saved_ms`), so nothing that counts `gate.result` counts a run that did not happen.

3. **The key** is `v1:` plus a SHA-256 over these, each length-delimited:
   - the committed code: `git ls-tree -r -z --full-tree HEAD` (mode, type, object id, path), always the whole repository whatever the caller's folder, without the ignored folders. Not the commit id, so an amended message, a squash or a report commit keeps it;
   - the gate id, the full command, and the caller's folder relative to the repository root;
   - `process.platform`, `process.arch`, `process.version`;
   - name and value of these environment variables, when set: `CI`, `NODE_OPTIONS`, any name containing `SHARD`, and those matched by `gateReuse.env` (exact names or a trailing `*`). A name containing TOKEN, SECRET, PASSW, CREDENTIAL or KEY is never read. Values are only hashed, never printed or stored;
   - the output of `gateReuse.versionCommand`, if set. If it fails there is no key.

   There is **no key** when, outside the ignored folders, `git status --porcelain --untracked-files=all --ignore-submodules=none` lists anything, or `git ls-files -v` shows a path marked assume-unchanged or skip-worktree (such a path can differ from HEAD without showing in status), or git fails. The key is computed before and after the command. A **pass** gets the key only if both exist and are equal; otherwise it is recorded without one and the script says so. A **failure** gets the key taken before the command, whatever the tree looks like afterwards: failing gates often leave files behind, and the failure must still count against that code. No key before the command means no key on either.

   The git calls drop inherited `GIT_*` variables, as `git_child` does, and set `GIT_OPTIONAL_LOCKS=0`.

   The key itself names no ticket and no path, so CI (HEL-2062, HEL-2294) can compute the same kind of key.

4. **Ignored folders** (`gateReuse.ignorePaths`): review reports are committed between reviews and must not make every result stale. Default: the fixed part of `specProvider.changeDir` before its first `<placeholder>`, cut back to whole folders (`specs/change-<NAME>` gives `specs`), for example `openspec/changes`; nothing when that part is empty. A project whose gate reads those files sets `ignorePaths: []` or gives that gate `reuse: false`. Entries are plain relative folders; config validation refuses absolute paths, `..`, glob or pathspec characters and an entry that covers the whole repository. All three listings (`ls-tree`, `status -z`, `ls-files -v -z`) are taken for the whole repository and filtered in the script by one function that compares whole path segments: `openspec/changes` covers `openspec/changes/x` and never `openspec/changes-x`. Git's own exclusion is not used, because `ls-tree` refuses it. A rename in `status` counts as clean only when both paths are ignored.

5. **What the key leaves out, and what covers it.** Git-ignored files (`node_modules`, `.env`, build output), tool versions beyond Node's, the database, the network and the clock. Also git history (commit messages, other branches such as `main`, a merge base): the key is the committed files, not the commit, so that a squash or a report commit keeps results. Covers: a record counts only in the same worktree folder, in the same ticket's run, after the run's last `run.start`, and for `gateReuse.maxAgeHours` (default 24). A gate that depends on more (git history, a shared database, a remote service) is given `reuse: false`. Two lanes with the same tree never share a result, because each reads only its own ticket's log.

6. **When a pass is reusable.** All of: reuse is enabled and the gate has not opted out; the run's last `run.start` names a speed other than `slow` (no `run.start`: no reuse); the current key equals the record's; `status=pass` and `exit_code=0`; same worktree, window and age as in decision 5; the log is a regular file (not a link) inside this ticket's `gate-logs/` folder and its SHA-256 matches; and **no** `gate.result` in the whole event log has this gate, this key and `status=fail`. That last rule makes a result that failed and passed on the same code never reusable; the later pass carries `after_failure=true`. A failure of a run whose script was itself told to stop (TERM or INT arrived and the command failed) carries `interrupted=true` and does not count as a failure of the code. A run that was told to stop and whose command still exited 0 may not have finished: it carries `interrupted=true` and no key, is never reused or spot-checked against, says so, and an interrupted spot check that exits 0 prints no `SPOT-CHECK` line. The exit status is unchanged. When a result is not reused the script prints one line with the reason, then runs the gate.

7. **Forgery and accident.** Caught: a record with no log, an altered log, a log elsewhere, a record from other code or another worktree. Not prevented: an agent that writes a matching log and event by hand, because it is the same user with the same files, and a signing key would be readable to it. The answers to that are the random spot check, the reviewer reading the log, and CI, which the merge checks require on the final commit and which never uses these records. The docs say so plainly.

8. **Logs** go to `<main checkout>/.concertino/runs/<TICKET>/gate-logs/<id>-<ms>-<pid>.log` (directory 700, file 600), after `redact-secrets.cjs` as `persist-evidence.sh` does. A short head names gate, command, folder, commit and key; a last line gives the exit status. If redaction or the write fails there is no log and no reuse; the gate's own status is unchanged. The id is reduced to `[A-Za-z0-9._-]` in the file name. They are removed with the run's folder by the existing pruning.

9. **Output.** A fresh run prints the full output as today, then one line on stderr naming the log and whether the result can be reused. A reuse prints `REUSED <id>: passed on this code <when>, <seconds> s, commit <sha>`, `log: <path>`, and the last 20 lines of the log, and exits 0. Reviewers open the log; the full text is not printed again because that is part of the cost being removed.

10. **Partial runs.** The script runs only whole configured commands and takes no extra arguments, so a shard run typed by hand is never recorded. A shard selected by an environment variable changes the key (decision 3); a project whose variable has another name lists it in `gateReuse.env`. A project that wants its shards reused configures each as its own gate; each has its own id and command, so one never stands for another or for the whole.

11. **Spot check.** `--spot-check <T>`: candidates are the gates that are reusable now; if none, the gates with a recorded pass in this run and worktree window (after the archive step the code key has changed); if none, the outcome is NONE. One is drawn at random with weight `1 / (seconds + 1)`: cheap gates are usual, an expensive one is never safe from being drawn. The draw is not steerable by argument or environment. It is run as `--fresh` with `spot_check=true`. The gate's output is followed by exactly one last stdout line, and the roles act on that line, never on the exit status (a failing `tsc` or `make` also exits 2): `SPOT-CHECK PASS <id>`, `SPOT-CHECK FAIL <id>`, `SPOT-CHECK NONE` (nothing recorded, nothing run) or `SPOT-CHECK SKIPPED` (`slow`: every gate is run anyway). The exit status is the gate's, 2 for NONE, 0 for SKIPPED. On FAIL the line adds `contradicts the pass recorded on this code` when there was a reusable pass for the current key, and otherwise `no reusable pass on this code` (other code, or a pass on this code that may not be reused). By decision 6 a failed key is never reused afterwards. A one-gate project's spot check is that gate.
    Who: the final-gate skeptic and the auditor, the two cold roles (the acceptance criterion). The evaluator is warm and does not. A skeptic that ran at least one gate itself and got no `REUSED` answer has re-run every matching gate and skips the spot check. A recorded gate that is no longer in `gates.json` is not a candidate. A role that sees no `SPOT-CHECK` line treats the check as not done.
    On FAIL, both roles run that gate once more with `--fresh` (one odd reading is not a verdict). If it fails again the skeptic REFUTEs with the output and the auditor ESCALATEs. If it passes, the gate is unstable on this code: both report it as a finding, and it does not by itself block. On NONE the skeptic runs the gates that match the changed files; the auditor notes it and relies on CI.

12. **`slow`** is read by the script from the run's own `run.start`, so no role text decides it. The evaluator's clean-worktree run is unaffected: another folder, and never reused.

13. **Role texts.** All refer to behaviour that exists in the script rendered by the same sync.
    - Executor: commit first, then run the gates, because uncommitted code has no key; after a failure fix, commit, run again. The isolation test of a gate-chain script (6a) still comes before the commit that wires it in.
    - Evaluator: run every matching gate through the script. For `REUSED`, open the log and check the command, the exit line and how many tests ran; use `--fresh` when the log does not show what is needed.
    - Skeptic, final gate: gets the same gate list; same rule; then the spot check. It no longer relies on the evaluator's pasted output.
    - Auditor: the spot check, once, before merging. The reactions are in decision 11.
    - Orchestrator: before creating the PR, run `--status` and put its table in the PR body and the final summary.
    - Law: a `REUSED` answer counts as fresh evidence once its log has been read; an agent's statement never does.

14. **Status.** `--status <T>` prints per gate: runs, reuses, failures, time spent, time saved, and whether it is reusable now or why not; then a total with `without reuse: N runs` (runs plus reuses, minus spot checks, which exist only because of reuse) and the net time saved (time saved by reuse minus time spent on spot checks, which may be negative). It counts events after the last `run.start`, writes nothing and exits 0. Only gates in `gates.json` count: `assert-phase.sh` and `start-servers.sh` also emit `gate.result` (`phase:setup`). The ticket id is upper-cased for the folder, as `emit-event.sh` does. A reuse followed by `--fresh` counts as two calls; the docs say so.

15. **Config and sync.** `gates.json` gains a `reuse` object (`enabled`, `ignorePaths`, `env`, `versionCommand`, `maxAgeHours`), already defaulted by sync, and `reuse: false` on a gate that opted out. The script never reads the project config. An older `gates.json` without `reuse` means no reuse, and an older script ignores the new fields, so a lane pinned to an older render keeps working across a sync.
    `gateReuse.enabled` defaults to true. Validation refuses a `gateReuse.env` entry that names, or can only match, a variable the script never reads (TOKEN, KEY, ...). Ids, commands and keys read back from events are compared as strings, because the event writer stores `42` and `true` unquoted. The docs say that `SHARD` is matched in upper case and that a name with both SHARD and KEY is never read.

16. **Dashboard:** a timeline label for `gate.reused`. No other view changes.

## What is taken from the interim script, and what is wrong with it

Taken: tree instead of commit, no key for a dirty tree, key before and after, only a pass, command and folder in the key. Fixed: a failure followed by a pass on the same code was reused; the log was never checked against the record; a line-based listing without mode-safe separators; environment that selects a shard was invisible unless typed into the command; any typed command was accepted, so a reviewer had to compare commands by eye; no age limit; skip-worktree files were not seen; nothing counted reuse.

## Risks / Trade-offs

- Independent verification is weaker than before. Mitigation: decisions 6, 7 and 11, CI, and `slow`.
- A failure caused by a broken setup makes that code's result permanently not reusable; the gate is simply run again.
- In a project with one long gate the spot checks repeat it, so the total may not fall until the gate is split. The docs and the status table say so.
- The default ignored folder is wrong for a project whose gate reads planning files. The docs list this as a check before the first sync.
- A gate that writes untracked, unignored files into the repository is never reusable; the script says why.

## Migration Plan

`concertino sync` delivers script, gate list and role texts together. No config is required; the docs list what a project should review (`env`, `reuse: false`, `ignorePaths`). Rollback: `gateReuse.enabled: false` and a sync, or revert.

## Measuring this ticket's own run

No gate list exists here and nothing may be synced into the main checkout. The executor renders with the worktree's own `bin/concertino sync --out=<new scratch folder> --config=<main checkout>/concertino.config.json` and copies only the git-ignored `gates.json` beside the worktree's `run-gate.sh` (which reads that one when the main checkout has none). Every role then uses the worktree's script as the new texts say. The orchestrator, not the executor, puts the `--status` table in the PR body before opening the PR, after the executor, evaluator and skeptic stages, and adds the auditor's result to its final report. "Before" is what the old texts would have run for the same calls: runs plus reuses, minus spot checks. As a second baseline it states how often the roles ran gates in earlier runs where that is recorded.

## Planner Notes

No new dependency and no breaking change. Self-approved: the auditor runs one gate although CI is green, because the ticket's acceptance criterion names every cold reviewer.
