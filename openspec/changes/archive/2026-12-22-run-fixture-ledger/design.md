## Context

Concertino renders into projects whose datastores it knows nothing about. It
cannot query or delete rows itself; only the project can say how. `cleanup.sh`
stops the dev servers early and later removes the worktree.

## Goals / Non-Goals

**Goals:** remove what a run created, by exact id; report what it modified;
fail loudly, with a check that is shown able to fail; never touch another run's
rows.

**Non-Goals:** per-run database isolation (CON-124); cleaning existing residue;
detecting rows nobody recorded when the project supplies no `probe`; any
database-specific code in concertino.

## Decisions

1. **Ledger of exact ids, not a sweep or isolation.** A prefix sweep needs a
   hand-kept FK order and can match another run's rows. Isolation is CON-124.

2. **Storage.** `<main checkout>/.concertino/runs/<TICKET>/fixtures.tsv`,
   appended one line per record: `op, kind, id, role, timestamp, note`
   (tab-separated), `op` one of `created|modified|removed|released`. It is in
   the main checkout so it outlives the worktree. `TICKET` is checked with the
   same ticket-shape test `emit-event.sh` uses (it becomes a path component);
   `kind` matches `^[A-Za-z0-9_.-]+$`; `id` and `note` may not contain tabs or
   newlines. An invalid record is refused with a non-zero exit.

   **Live claim.** A ledger claims `(kind, id)` while its latest
   `created|removed|released` record for it is `created`. `teardown` appends
   `removed` as soon as `exists` answers `absent` for a claimed item (whether
   it deleted it or found it gone). A later `created` for the same id is a new
   claim. `check` writes nothing.

3. **Interface.**
   `fixtures.sh record <TICKET> created|modified <kind> <id> [note]`,
   `fixtures.sh check <TICKET>` (deletes nothing),
   `fixtures.sh teardown <TICKET>`,
   `fixtures.sh release <TICKET> <kind> <id> <reason>` (drops a claim without
   deleting; reason required; printed by every later `check`/`teardown`).
   `check` and `teardown` end with one line:
   `RESULT fixtures=<none|pass|fail> created=N removed=N absent=N remaining=N exempt=N modified=N unrecorded=N`.
   `created` is the distinct ids this run ever recorded as created (released
   ones excluded), `removed` those this invocation deleted, `absent` those
   already gone, so before-and-after can be checked against exact ids. Exit 0
   only for `none` or `pass`, 1 for `fail`, 2 for a refused invocation and 3
   for a ticket argument that is not a ticket id (there is no ledger it could
   name, and the caller can tell that apart without judging the shape itself).

4. **Project contract (`devData`).** `delete` and `exists` are shell commands
   run with `CONCERTINO_FIXTURE_KIND`, `CONCERTINO_FIXTURE_ID` and
   `CONCERTINO_TICKET_ID` in the environment. Ids are never spliced into the
   command text. `exists` must exit 0 and print exactly `present` or `absent`;
   anything else is an error. An exit-code contract was rejected because a
   broken command exiting 1 would read as "absent" and pass. `probe` (optional)
   exits 0 and prints `kind<TAB>id` lines for rows the project can attribute to
   this ticket. Commands run from the worktree, or the main checkout once the
   worktree is gone, and must not depend on the dev servers. They are written
   to `.concertino.env` only when configured, so other projects render
   byte-identically.

   **Where `devData` is read.** Roles run scripts from the worktree, whose
   `scripts/concertino/` has no `.concertino.env`. `fixtures.sh` sources the
   copy next to itself and, when there is none, the main checkout's
   `scripts/concertino/.concertino.env` (as `emit-event.sh` does).

5. **Teardown.** Take claimed entries, newest first. For each: ask `exists`; if
   present run `delete`, then ask `exists` again. The second answer alone
   decides. A non-zero `delete` is printed and never changes the result by
   itself, so a delete refused by a foreign key on one pass can succeed on the
   next. Repeat passes over what remains while a pass removes at least one,
   which resolves dependency order without a hand-kept list. Anything still
   present after the last pass, or any `exists` or `probe` error, is `fail`,
   and each such id is printed.

6. **Nothing but this run's creations is deleted.** `modified` entries are only
   listed. Recording `created` for an id this run recorded as `modified` and
   never as `created` is refused. An id on which another ticket's ledger holds
   a **live claim** is never deleted; it is printed with that ticket and the
   result is `fail`. When both claims are live, both runs fail until a person
   decides whose row it is and runs `release` on the other ledger. Claims end
   at `removed`, so a finished run never blocks a later one that reuses an id.
   `probe` output is reported, never deleted. When `probe` is configured it
   always runs, even with an empty ledger: a probed id that is not exempt and
   not claimed by this run counts as `unrecorded` and fails, and a probe that
   exits non-zero or prints a malformed line fails.

7. **Exempt categories.** `devData.exempt` is a list of `{kind, reason}`, both
   required. Exempt entries are not deleted; each is printed with its reason.

8. **`none`, `pass` and no config.** `none` (exit 0) means there was nothing
   to check: no `created` entry and no `probe` configured. With a `probe`
   configured, an empty ledger and an empty probe is `pass`. No `devData` but
   claimed entries: `fail`, naming the missing config. Never a silent pass.

9. **Where it runs.** The orchestrator runs `teardown` in Delivery after the
   final gate, and whenever it halts or parks a run. `cleanup.sh` runs it again
   (idempotent: already-removed ids read `absent`) after the existing
   worktree guard and before any destructive step. A `fail` there refuses, so
   the state stays retryable; `--force-teardown` overrides and says so. The
   existing `RESULT` line gains a trailing `fixtures=` field. The orchestrator
   copies the modified list and exemptions into the closing comment.

    A halted or parked run has no closing comment, so the orchestrator puts
    the same list in its final report. When `cleanup.sh` has no `TICKET_ID`
    argument and the worktree basename is not ticket-shaped it says that no
    ledger was checked.

    `cleanup.sh` carries no ticket-shape test of its own (CON-64): it reads
    `fixtures.sh`'s exit 3 and reports `fixtures=unchecked`, with a note. It
    also reports `unchecked`, silently, for a render with no `fixtures.sh` and
    no ledger for the ticket; with a ledger and no script it refuses.

10. **Unremoved claims outlive retention.** `lib/ui/retention.js` keeps a run
    directory whose `fixtures.tsv` has a live claim, however old: that file is
    the only list of the leftover ids.

11. **Roles.** A short shared rule: record each row, account or database role
    immediately after creating it; record `modified` before changing a row you
    did not create; never delete a row you did not create. Executor, evaluator
    and skeptic each get it. The auditor creates no data.

## Testing (hermetic)

`test/scripts/fixtures.test.sh`: a temp git repo with two real linked
worktrees and a directory of files as the datastore (`delete`/`exists`/`probe`
are tiny scripts over it). It covers: red arm first (a `delete` that does
nothing leaves the fixture and the check fails), then the clean run passing;
`check` failing on a left fixture; FK-like ordering (`delete` exits non-zero
while a child exists, result `pass`); another run's rows surviving, both
teardowns from their own worktree; reuse of an id after another run removed it;
two live claims and `release`; invocation from a linked worktree with the env
file only in the main checkout; an unrecorded row with an empty ledger; the
modified, exempt, broken-`exists`, broken-`probe` and no-config cases; and
`cleanup.sh` refusing, then succeeding. A retention test keeps a run with a
live claim. No network, no database.

## Risks / Trade-offs

- [An agent forgets to record] → only `probe` catches it; docs say so plainly.
- [An orchestrator dies without halting] → no teardown runs; docs say so and
  give the `teardown <TICKET>` command to run by hand.
- [A project `delete` cascades onto shared rows] → project-owned; documented.
- [A broken command blocks cleanup of a merged PR] → loud, retryable, with the
  existing override.
- [Two runs append at once] → each run has its own ledger file.
