## Skeptic Report — final gate (round 1, skeptic-final-1.md)

Reviewed f1f45b46120776475c256c50965035b4a8682f7e against base 19b076f69931e9bfa4b2c4ec5262a2f6f4b96e5c.

### What I verified (with evidence)
- Ticket read from Linear and from `ticket.md`: the four "Done when" lines and two "Must not" lines agree.
- Diff read: `lib/next/{decide,facts,planning}.js`, the two test files, the change documents.
- Gate `test`, run with `--fresh`: exit 0, 221 of 221 files passed, 0 not run. No call answered `REUSED`, so no spot check.
- Mutations on a disposable export of HEAD, over `next-run.test.js` and `next-decide.test.js` (81 tests, all pass unchanged):
  removing the `isFile` rule fails the link test; restoring "any archive ends the list" fails the edited-ticket test and
  the `next-decide` expectation; removing the auditor-report exclusion fails the auditor test; removing the move pairing
  fails three archive tests; removing the binding-spec skip fails four.
- Real-git probes on the helpers of `next-run.test.js`, list applied and folder archived in the executor run:
  pure move `finished` (control); committed binding-spec hand edit, committed link in place of a binding spec, added
  unrelated binding spec, edited delta, rewritten or deleted `ticket.md`, and a later executor editing the archived
  ticket each lead to `resume evaluator`; an uncommitted binding-spec edit leads to `resume executor`. Design
  decision 4's statement that the gate scripts catch a committed binding-spec edit holds.
- The same probe with the executor's return recorded `outcome=error` or `outcome=empty` answers `finished`.
- UI: none configured, not applicable.

### Acceptance criteria
- Link in place of `openspec/config.yaml`: met (test and mutation).
- `ticket.md` edited and folder archived in one executor run: met only when that run's return is recorded with a result;
  not met for `error` or `empty` (request 1).
- A folder only moved still counts as finished: met.
- An allowed `design.md` edit still counts as finished: met.
- Must not pass a gate: the clean-check path still requires both reviews to cover the code. Must not re-review on the
  ordinary path: met (test "orchestrator archiving and merging the specs after finished").

### Verdict: REFUTE

### Change Requests
1. [behaviour] `lib/next/decide.js`, `listDue`: `if (archived && !returnedBetween(at)) return null;` drops the list
   check when the executor run that edited and archived ended in `error` or `empty`, because `executorReturned`
   excludes both outcomes. How it fails: confirm with a list; the executor edits `ticket.md` and archives the folder;
   its `agent.return` is recorded with `outcome=error` (or `empty`); `next` answers `finished`, "both reviews cover the
   code". The changed ticket reaches delivery with no review. Without the archive the same run leaves the list due and
   the executor is resumed, so a later return still checks every change; the archive removes that second chance.
   This also happened before this change, and no normal step archives from an executor, so the path is rare; it is
   still the case the second "Done when" line describes.
   Fix: end the list for an archive only while no executor return of any outcome follows the confirmation (for example
   test `e.kind === 'agent.return' && e.agent === 'executor'` for this one condition). The list then stays due, the
   executor is resumed, and the run after it is checked. Add real-git tests for `error` and `empty` in
   `test/next-run.test.js`, and correct the wording "returned a result" for the archive clause in
   `specs/next-action/spec.md` (and design decision 3).

### Non-blocking notes
- `evaluation-2.md` is untracked in the worktree.
- As `evaluation-2.md` says, commit 604e9d30 still holds a local path; the branch must only be pushed squashed.
