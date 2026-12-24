## Skeptic Report — design gate (round 1, skeptic-design-1.md)

### What I verified (with evidence)
- Spawn guard: `assert-cwd.sh` returned `READY ambient=/home/matt/Development/concertino branch=task/run-fixture-ledger-teardown/CON-157`.
- Read `ticket.md`, `proposal.md`, `design.md`, `tasks.md`, the spec delta and `workflow-state.md`. HEAD is `d34927e`; the change dir is untracked; no source edits yet.
- Read `core/scripts/cleanup.sh` in full. The planned insertion point (after the CON-171 guard, before worktree removal) exists, and `fail()` gives a retryable refusal.
- Read `core/scripts/emit-event.sh` lines 225-255: a worktree's `scripts/concertino/` never holds `.concertino.env`, so that script falls back to the main checkout's copy. `cleanup.sh`, `start-servers.sh` and `setup-worktree.sh` source only the copy next to the script.
- Read `lib/ui/retention.js`: `prune` removes the whole `.concertino/runs/<TICKET>/` directory for a completed run past the window; `lib/ui/watch.js:219` runs it.
- `.claude/settings.json` allow-lists only `merge-pr.sh` among the scripts, so adding `fixtures.sh` needs no permission change. Task 4.2 is consistent.
- No tests run (design gate). Load 1.39-1.75, available memory 47-49 GB.

### Scope judgment
The verdict does **not** rest on scope. The split is sound: the ticket lists three mechanisms and picks none, per-run database isolation is larger and stays with CON-124, and cleaning existing residue in a consuming repo is not part of any of the four acceptance criteria. All four ACs have a task. One honest limit to carry into the PR: AC1 holds only for rows that were recorded, or that a project-supplied `probe` finds (already listed under Risks and task 4.1). AC4 on real temporary linked worktrees with a fixture datastore is adequate. The change requests below are defects inside the chosen mechanism.

### Verdict: REFUTE

### Change Requests

1. **The other-run guard never expires, and there is no record of a removal** (design decisions 2, 5, 6). The ledger has only `created` and `modified`. "An id that another ticket's ledger holds as `created` is never deleted" therefore matches finished runs whose items were removed long ago. Ledgers live in the main checkout and persist until retention, if it runs at all. Natural ids recur (role names, emails, fixed seed ids): ticket A creates role `test_reader` and tears it down, ticket B later creates the same one, and B's teardown reports a conflict and fails on every retry, so `cleanup.sh` refuses until `--force-teardown`. The guard must apply only to live claims, for example by appending a `removed` record once `exists` answers `absent` (and saying how `removed` affects later `created`/`modified` records, `check` and the counters). Also state what happens when two ledgers hold a live `created` claim on the same id (both fail; how a person resolves it). Add the reuse-after-teardown case to the tests.

2. **Where `fixtures.sh` finds `devData`, and when `probe` runs, are unspecified** (decisions 4, 8, 9). The orchestrator and roles run scripts from the worktree, whose `scripts/concertino/` has no `.concertino.env`. Following the sibling convention (source next to the script), a configured project looks unconfigured there: `probe` is never run, and with no `created` entry the result is `none`, exit 0. State the resolution order (next to the script, then the main checkout, as `emit-event.sh` does). Also state that when `devData.probe` is configured it runs even with zero `created` entries, what `none` versus `pass` means in that case (decision 8 covers only the no-`devData` case), and that a failing or unparsable `probe` is `fail`. Test: invocation from a linked worktree with the env file only in the main checkout, and an unrecorded row with an empty ledger.

3. **`delete` errors are read two ways** (decision 5 and the spec's "any command errors"). Decision 5 says the second `exists` answer decides and not `delete`'s exit status, then says "any command error is `fail`". Under the second reading a `delete` refused for a foreign key on pass 1 fails the run even though pass 2 removes the row, which defeats the multi-pass ordering. Say that a non-zero `delete` is only printed and never by itself changes the result, that only an `exists` or `probe` error does, and align the spec requirement. The FK-ordering test should use a `delete` that exits non-zero while a child exists and expect `pass`.

4. **The record of unremoved items can be deleted** (decision 9, decision 2). After `--force-teardown`, `cleanup.sh` goes on to emit `run.end status=delivered`; a halted run whose teardown failed also ends up complete. `retention.prune` then removes the whole run directory, `fixtures.tsv` included, after the retention window, and the only list of the leftover ids is gone without any report. Either have retention keep a run whose ledger has unremoved `created` entries (add `lib/ui/retention.js` and a test to the tasks), or record in the design why losing it is accepted and where the ids are preserved instead.

### Non-blocking notes
- Decision 2 validates `kind`, `id` and `note`, but not `TICKET`, which becomes a path component. Reuse the `looks_like_ticket` shape check from `emit-event.sh`.
- `cleanup.sh` falls back to the worktree basename when `TICKET_ID` is omitted; for a non-conforming basename that reads an empty ledger and reports `none`. Worth a printed note.
- An orchestrator that dies without halting runs no teardown, and `cleanup.sh` only runs for delivered runs. The ticket asks that abandoned runs clean up, so name this limit in the docs and say how to run `teardown <TICKET>` by hand.
- Decision 9 copies the modified list into the closing comment. A halted or parked run has none, so say the list also goes in the orchestrator's final report.
