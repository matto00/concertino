## Evaluation Report — EVAL_CYCLES=0 (evaluation-1.md)

Reviewed `e0b7964961bfb1b5cb8f04121c0eae763d74910d` against live base `9f18eba62d95b7cc0d0242109ced50ac814ee603`.
There is no design CONFIRM: the owner chose by form (`CON-308-1798723463312-308182`, answer source
`form-hook`) to proceed after the round 4 REFUTE. The one fix that round named is in the spec.

### Phase 1: Spec Review — FAIL

Issues:
1. The spec delta claims more than the code does. `specs/github-ticket-ids/spec.md`, requirement "One
   spelling for a GitHub ticket", says "every script and command that takes a ticket id SHALL accept
   `#12` and treat it ... as the one ticket `GH-12`", and its scenario "Later calls use another form" says
   "any script or command". `concertino answer <ticket>` and the dashboard take a ticket id and have no
   mapping (`git grep -nE 'filedId|canonicalIn' -- lib/cli/answer.js lib/ui` finds nothing). Leaving them
   alone is the owner's ruling, and `design.md` and `docs/config-reference.md` both say so. The spec does
   not, and it is the text that is archived into `openspec/specs/`.

Otherwise: the ticket's four "Done when" items and its "Must not" are met (setup, dispatch and `check`
with `#12`; `#12` in the docs and example; `HEL-12` refused; `GH-12` runs keep their folder, worktree and
ports; Linear and local pins). Tasks are marked done and match the diff. No scope creep seen. No
`CONSTRAINTS` entries to honour. The pre-existing test fixtures moved from `TEST-1`-style ids to `GH-<n>`
because a GitHub project now refuses them, which is the intended change.

### Phase 2: Code Review — PASS

Issues: none blocking.
- Gate `test`: `REUSED`. I opened the log it names
  (`.concertino/runs/CON-308/gate-logs/test-1798758810693-2144921.log`): command `npm test`, commit
  `e0b79649`, "223 of 223 files passed, 0 failed, 0 not run", `exit status: 0`.
- `test/ticket-id.test.js` alone, on a scratch export of HEAD: 16/16 pass. With the mapping removed
  (`canonicalIn` and `canonicalTicketId` made identity): 4 pass, 12 fail. The 4 that pass are the render
  test and the Linear pins, as expected. I did not mutate individual call sites: the guard refused an
  in-place edit (`sed -i`) and no Edit tool was available to me, so only this whole-rule mutation was run.
- `scripts/concertino/` copies match `core/scripts/` apart from sync markers.
- Ids are passed to `node` as one quoted argument; the env file is matched, never sourced; a failed
  mapping fails the caller.

### Phase 3: UI Review — N/A

### Overall: FAIL

### Change Requests
1. [contract] `openspec/changes/accept-hash-github-ids/specs/github-ticket-ids/spec.md`. How it fails: on
   a GitHub project with a run `GH-12`, `concertino answer 12 <value>` is refused and
   `concertino answer '#12' <value>` addresses `runs/#12`, while the spec says every command SHALL treat
   both as `GH-12`. Exact edit: under "### Requirement: One spelling for a GitHub ticket", append to the
   requirement paragraph: "`concertino answer` and the dashboard are not covered: they read an id as
   written (CON-345 removes them)." No code change.

### Non-blocking Suggestions
- The new orchestrator sentence keeps `#<n>` in commit subjects. `concertino queue` never reads `#12` from
  a subject (`docs/queue.md`), so such a ticket counts as merged only through a delivered run, where a
  `GH-12:` subject would also have counted. This follows design Decision 7; worth knowing.
- `lib/cli/queue.js` passes `--out` to `ticketId` through a module variable (`outOfThisCall`). A parameter
  would be clearer.
- The executor's note that one test-file edit used a heredoc against its instructions was passed to me by
  the caller. I saw no damage from it: the files load and the recorded full run passed.
