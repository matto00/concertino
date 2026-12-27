## Skeptic Report — design gate (round 1, skeptic-design-1.md)

Reviewed commit: 33d78935b20d126785ca414229cdeceaea34be8d

### What I verified (with evidence)

- Read ticket, proposal, design, tasks, both spec deltas, and `core/scripts/run-gate.sh`, `emit-event.sh`, `redact-secrets.cjs`, `lib/cli/render.js` (`gateList`, `gates` block, `renderGatesJson`), the evaluator, auditor and executor role texts, the law, and `openspec/specs/configured-gate-telemetry/spec.md`. `prior-reports.sh`: `READY count=0`.
- Holds: `run.start` carries `speed` and `worktree` (this run's own log). `gates.json` comes from `gateList`, so opt-out and defaults have one place to go. `redact-secrets.cjs` works on a file as the design needs. `git ls-files -v` shows a skip-worktree file as `S` while status is empty (probed, git 2.98.0). `git status ... -- ':(top,exclude,literal)openspec/changes'` hides a changed report, still shows an untracked `src/new`, and works from a subfolder (probed).
- Does not hold, each probed in a scratch repo (since removed):
  1. Failure that dirties the tree. A gate that exits 1 and leaves `test-results/t`: key before = `3450198616ac`, after = none. Remove the file, run again, pass: key before and after = `3450198616ac`.
  2. `tsc --noEmit` on a file with a type error: exit 2. `make` with a failing recipe: exit 2.
  3. `emit-event.sh gate.result` with a 1000-character command and 300-character `first_error`: fits for ASCII; for `中` or an emoji it logs only `truncated:true`, with no gate, key or status.
  4. `git ls-tree -r HEAD -- ':(top,exclude,literal)openspec/changes'`: `fatal: pathspec magic not supported by this command: 'exclude'`, exit 128.
  5. `scripts/concertino/gates.json` exists neither in the concertino main checkout nor in this worktree.

### Stated selection criterion

"reuse only when nothing the script can see could have changed the result; when unsure, run the gate."

### Verdict: REFUTE

The approach is right: one script decides, the event is the record, the key is over content. The items below are gaps in the rules, not a wrong direction.

### Change Requests

1. **A failure can disappear from the "pass after failure" rule (decisions 3 and 6).** If the key differs before and after, or is missing after, the result is "recorded without a key". A failing gate often leaves files behind (browser traces, snapshots). Its failure then has no key; the leftovers are removed, the retry passes, and that pass is reusable with no `after_failure`. This breaks the driver's requirement and decision 6's own claim that such a result is "never reusable" (probe 1). A failure must count against the key taken *before* the command, whatever the tree looks like afterwards; only a pass needs both keys equal. Say which field carries it, update the spec requirement ("one during which the code changed, SHALL have no key"), and add the test.

2. **A failure event that loses its fields also disappears (decision 2).** The limit is 1000 *characters* of command, but the event limit is 4000 *bytes*. A truncated failure keeps no gate, key or status (probe 3), so a later pass on that code is reusable. Bound the added fields by encoded bytes so the line always fits, and say what happens when a failure could not be recorded: for example, emit again with only the essential fields. Test with a long non-ASCII command.

3. **Exit 2 means two opposite things in the spot check (decisions 11 and 13).** `--spot-check` exits with the gate's own status, and also exits 2 for "nothing recorded". The auditor is told "Exit 2 is noted, not a failure". A failing `tsc --noEmit` or `make` gate exits 2 (probe 2), so the auditor would wave a real failure through and merge. Make the outcomes distinguishable, for example by one final line such as `SPOT-CHECK PASS|FAIL|NONE|SKIPPED`, and have the role texts act on that line, not on the status. Add a test with a gate that exits 2.
   In the same decision:
   - Say what the *skeptic* does when the spot check fails. Only the auditor's reaction is given.
   - In the fallback case (key changed since the pass), the failure does not contradict a pass on this code. The message must say so instead of blaming the record.

4. **The canonical spec will contradict the new one.** `openspec/specs/configured-gate-telemetry/spec.md`, "Configured gates record their result", says `run-gate.sh <TICKET_ID> <gate-id>` SHALL run the command and emit one `gate.result`, and "Passing gate" records a pass every time. After this change the same call may run nothing and emit `gate.reused`. The delta modifies only "Roles run gates through the script", although `proposal.md` says this capability changes so that "`gate.result` carries the record fields". Add a MODIFIED block for that requirement covering the reuse exception and the new fields.

5. **Task 4.1 cannot be done as written.** `run-gate.sh` refuses when there is no gate list, and there is none here (probe 5). The run may not sync into the main checkout. Write down the procedure: render with `--out` into a new scratch folder and call that folder's `run-gate.sh` with the worktree as the working folder, or another route that stays inside the brief. Also say who fills in the table and when. Reuses happen in the evaluator, skeptic and auditor stages, so the executor cannot complete the before/after comparison before evaluation. State what the "before" number is measured from.

6. **Decision 4 prescribes something git refuses.** "Consumers pass them to git as literal, excluded pathspecs" fails for the `git ls-tree` that decision 3 names (probe 4). Say how the listing is filtered: by whole path segments in the script, or with a command that accepts exclusion. It must agree with the `git status` and `git ls-files -v` checks, including `openspec/changes-x` next to `openspec/changes`, and must cover the whole repository when called from a subfolder: `ls-tree -r HEAD` lists only the current folder there (seen in a probe). Name both cases in the tests. A key over only the caller's subfolder would reuse a pass after a change elsewhere in the repository.

### Non-blocking notes

- `emit-event.sh` writes a value of `42` or `true` unquoted. A gate id or command of that shape comes back as a number or boolean, so compare as strings.
- Validation should refuse a `gateReuse.env` entry that names a never-read variable (TOKEN, KEY, ...). Silently skipping it leaves the project believing it is in the key.
- The default ignored folder is unsafe for a project whose gate reads planning files. The docs should say it as a check to make before the first sync, not only as a limit.
- A skeptic who got no `REUSED` answer has just run every gate, and the spot check then runs one again. Consider skipping it when that review had nothing to reuse; the owner's aim is fewer repeats.
- `git status` can take the index lock to refresh it. `GIT_OPTIONAL_LOCKS=0` avoids disturbing a parallel commit.
- For a project with one gate (this repository) the auditor's spot check is a new full run, so the total may not fall. The design says so; the PR's table should too.
