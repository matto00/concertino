## Skeptic Report — design gate (round 2, skeptic-design-2.md)

Reviewed commit: 7397a9c3783c06f084246add22a204aa5fbcfaf2

### What I verified (with evidence)

- Read the brief, `prior-reports.sh` output (`READY count=1`), ticket, proposal, design, tasks, both deltas, the canonical `configured-gate-telemetry` spec, and the code they touch: `run-gate.sh`, `emit-event.sh`, `setup-worktree.sh` (`run.start`), `gateList`/`gates` block/`renderGatesJson`, and the executor, evaluator, skeptic and auditor role texts and the law.
- Probes in new scratch folders (left in place, see notes): git listings from a subfolder; assume-unchanged file changed on disk (`status` empty, `ls-files -v` shows `h`, so decision 3 catches it); a rename into the ignored folder (`status -z` gives both paths); event size (3005 bytes); the scratch render for this ticket's own measurement.
- This run's `run.start` in the event log carries `speed` and `worktree`, as decisions 5, 6 and 12 need. Run folders are deleted recursively by `lib/ui/retention.js`, so `gate-logs/` goes with them.
- Every acceptance criterion and driver requirement has a decision and a task. Merge checks, permissions and the agent guard are not touched. Executor "commit first, then gates" fits the clean-tree key and keeps step 6a before the wiring commit.

### Stated selection criterion

"reuse only when nothing the script can see could have changed the result; when unsure, run the gate."

### Prior change requests

- skeptic-design-1.md #1:

  > 1. **A failure can disappear from the "pass after failure" rule (decisions 3 and 6).** If the key differs before and after, or is missing after, the result is "recorded without a key". A failing gate often leaves files behind (browser traces, snapshots). Its failure then has no key; the leftovers are removed, the retry passes, and that pass is reusable with no `after_failure`. This breaks the driver's requirement and decision 6's own claim that such a result is "never reusable" (probe 1). A failure must count against the key taken *before* the command, whatever the tree looks like afterwards; only a pass needs both keys equal. Say which field carries it, update the spec requirement ("one during which the code changed, SHALL have no key"), and add the test.

  RESOLVED. Failure must count against the key taken before the command: design decision 3 ("A **failure** gets the key taken before the command, whatever the tree looks like afterwards"). Field: `key` on the `gate.result` (decision 2). Spec requirement changed ("neither SHALL a pass during which the code changed. A failure SHALL keep the key of the code it started on") with scenario "Failure that leaves files behind". Test: task 2.3.

- skeptic-design-1.md #2:

  > 2. **A failure event that loses its fields also disappears (decision 2).** The limit is 1000 *characters* of command, but the event limit is 4000 *bytes*. A truncated failure keeps no gate, key or status (probe 3), so a later pass on that code is reusable. Bound the added fields by encoded bytes so the line always fits, and say what happens when a failure could not be recorded: for example, emit again with only the essential fields. Test with a long non-ASCII command.

  RESOLVED. Bounded by encoded bytes: decision 2, 1200 JSON-encoded bytes for `command`. I emitted a 1200-byte non-ASCII command, a 300-emoji `first_error` and real path lengths: 3005 bytes, RECORDED. Failure that loses its fields: second emit with the essential fields only, and such a pass has no log and is not reusable. `emit-event.sh` does report the loss (exit 1, "written WITHOUT its fields"). Test: task 2.3 and the scenario "Command too long for one event".

- skeptic-design-1.md #3:

  > 3. **Exit 2 means two opposite things in the spot check (decisions 11 and 13).** `--spot-check` exits with the gate's own status, and also exits 2 for "nothing recorded". The auditor is told "Exit 2 is noted, not a failure". A failing `tsc --noEmit` or `make` gate exits 2 (probe 2), so the auditor would wave a real failure through and merge. Make the outcomes distinguishable, for example by one final line such as `SPOT-CHECK PASS|FAIL|NONE|SKIPPED`, and have the role texts act on that line, not on the status. Add a test with a gate that exits 2.
  >    In the same decision:
  >    - Say what the *skeptic* does when the spot check fails. Only the auditor's reaction is given.
  >    - In the fallback case (key changed since the pass), the failure does not contradict a pass on this code. The message must say so instead of blaming the record.

  RESOLVED, each part. Outcomes: decision 11, one last stdout line PASS / FAIL / NONE / SKIPPED, and roles act on it, never on the status. Test with a gate that exits 2: task 2.4. Skeptic's reaction: re-run with `--fresh`; second failure is a REFUTE, a pass is a reported finding. Fallback wording: FAIL says "contradicts the pass recorded on this code" or "the recorded pass was on other code".

- skeptic-design-1.md #4:

  > 4. **The canonical spec will contradict the new one.** `openspec/specs/configured-gate-telemetry/spec.md`, "Configured gates record their result", says `run-gate.sh <TICKET_ID> <gate-id>` SHALL run the command and emit one `gate.result`, and "Passing gate" records a pass every time. After this change the same call may run nothing and emit `gate.reused`. The delta modifies only "Roles run gates through the script", although `proposal.md` says this capability changes so that "`gate.result` carries the record fields". Add a MODIFIED block for that requirement covering the reuse exception and the new fields.

  RESOLVED. The `configured-gate-telemetry` delta now has a MODIFIED "Configured gates record their result" with the reuse exception and the new fields; all three old scenarios are kept. `openspec validate --strict`: valid.

- skeptic-design-1.md #5:

  > 5. **Task 4.1 cannot be done as written.** `run-gate.sh` refuses when there is no gate list, and there is none here (probe 5). The run may not sync into the main checkout. Write down the procedure: render with `--out` into a new scratch folder and call that folder's `run-gate.sh` with the worktree as the working folder, or another route that stays inside the brief. Also say who fills in the table and when. Reuses happen in the evaluator, skeptic and auditor stages, so the executor cannot complete the before/after comparison before evaluation. State what the "before" number is measured from.

  RESOLVED, each part. Procedure: design "Measuring this ticket's own run". I ran the render (`sync --out=<scratch> --config=<main>/concertino.config.json`): it wrote `gates.json` with the one gate `test`, and neither checkout changed. `run-gate.sh` lines 45-54 read the list beside the script when the main checkout has none, and the file is git-ignored, so the tree stays clean. Who and when: the orchestrator, before the PR, after executor, evaluator and skeptic (task 4.2). "Before": runs plus reuses, minus spot checks.

- skeptic-design-1.md #6:

  > 6. **Decision 4 prescribes something git refuses.** "Consumers pass them to git as literal, excluded pathspecs" fails for the `git ls-tree` that decision 3 names (probe 4). Say how the listing is filtered: by whole path segments in the script, or with a command that accepts exclusion. It must agree with the `git status` and `git ls-files -v` checks, including `openspec/changes-x` next to `openspec/changes`, and must cover the whole repository when called from a subfolder: `ls-tree -r HEAD` lists only the current folder there (seen in a probe). Name both cases in the tests. A key over only the caller's subfolder would reuse a pass after a change elsewhere in the repository.

  RESOLVED, each part. Filter: decision 4, one function in the script on whole path segments for all three listings; git's exclusion is not used. Whole repository: probed from a subfolder, `ls-tree -r -z --full-tree HEAD` lists every file; `status -z` too, with both rename paths. `ls-files -v` lists only the subfolder unless run from the top, which "taken for the whole repository" requires. Tests for `openspec/changes-x` and the subfolder: task 2.3.

### Criterion drift

Unchanged: word for word the criterion recorded in round 1.

### Verdict: CONFIRM

The six earlier requests are answered in the artifacts and hold against the code. The design states each behaviour in one way, so it can be built. Note 1 must be corrected before the spec is archived; the final gate should check it.

### Non-blocking notes

1. **Spec wording is stricter than the design in three places** (`specs/gate-result-reuse/spec.md`). The design's behaviour is the right one; add the exceptions to the spec, ideally before execution:
   - "the final-gate skeptic and the auditor SHALL call it once per review": decision 11 lets a skeptic who got no `REUSED` answer skip it.
   - "no failure is recorded for the same gate and key": decision 6 excludes a failure marked `interrupted=true`.
   - Scenario "Recorded pass is contradicted" says every FAIL contradicts the recorded pass: decision 11 has a second wording when the pass was on other code.
2. The skeptic's skip should require that it ran at least one gate itself. If no gate matched the changed files, "none answered REUSED" is also true and nothing was re-run.
3. Record `commit` as an event field. Decision 9 prints it on reuse and the owner asked to "stamp gates with commit hashes", but decision 2 does not list it; it is only in the log's head.
4. Default ignored folder: cut to whole segments. `specs/change-<NAME>` has the fixed part `specs/change-`, which is not a folder.
5. `--status` and the lookup must ignore the `gate.result` events of `assert-phase.sh` and `start-servers.sh` (such as `phase:setup`), and use the ticket id in upper case, as `emit-event.sh` does for the folder.
6. A reuse followed by `--fresh` for the same need counts as two in "without reuse". Say so, or do not count that reuse.
7. A recorded gate that is no longer in `gates.json` must not be a spot-check candidate, otherwise no outcome line is printed. Role texts should treat a missing line as not done.
8. A name containing both SHARD and KEY is never read, and SHARD is matched in upper case only. Document this under `gateReuse.env`.
