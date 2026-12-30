## 1. Check

- [x] 1.1 `lib/ticket/parts.js` and `lib/ticket/check.js` (design D2-D4), with `test/ticket-check.test.js`: invented tickets in the raw Linear, definition and GitHub forms; line and migration patterns in both directions; the drift test against `core/commands/ticket.md`
- [x] 1.2 `lib/ticket/read.js` (D1, D5, D6): export the transport and scrubbing from `core/scripts/lib/ticket-lookup.cjs`, re-render the tracked copy; tests with the existing https stub and a stub `gh` that answer in the real shapes (design, Context), including no key, network error, unknown id, cut-off blocker list, and that the key never appears in output
- [x] 1.3 `lib/cli/ticket.js`, `bin/concertino`, help and completion

- [x] 1.4 Design-gate notes: the part-ending lines also match with code marks (``* `origin_kind`: followup``, see `ORIGIN_NEEDLE` in `follow-up-rules.cjs`), with a test for an empty `Surfaces`/`Check` before them; `test/queue-fixture.js` gets a `local` provider config so existing `next` tests still claim; the queue tests' unknown-id stub uses the real response shape

## 2. Queue

- [x] 2.1 `lib/cli/queue.js` (D7), with tests in `test/queue-cli.test.js` (or a new file): pass over, recorded reason, fixed ticket claimed by the next call, unknown first id with the second claimed, unread all, local, no config, lanes full makes no request, `queue` makes no request
- [x] 2.2 Measure one real `ticket check CON-336` and record the time in `changed-files.md`

## 3. Text

- [x] 3.1 The `mechanical` line in `core/commands/ticket.md`
- [x] 3.2 `docs/ticket-check.md` (rules, outcomes, exit status, providers, what a driver does with a failing ticket), `docs/queue.md`, fleet-driver skill section 1 (what exit 3 and exit 1 of `queue next` now mean: bring the named tickets up to date and call `next` again; a ticket that could not be checked is not dispatched) and a few lines in section 11; the `queue next` line in `lib/cli/help.js`
