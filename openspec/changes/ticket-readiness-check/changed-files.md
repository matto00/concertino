# Changed files

- `lib/ticket/parts.js` — part names, `none` and the mechanical label (new)
- `lib/ticket/check.js` — the rules, pure; body reading and `Blocked by:` lines (new)
- `lib/ticket/read.js` — Linear and GitHub read, `unread` causes marked own or global (new)
- `lib/cli/ticket.js` — `concertino ticket check` (new)
- `lib/cli/queue.js` — `next` claims only a ticket that passes the check
- `lib/cli/ticket-command.js` — exports `ticketBody` for the definition drift test
- `lib/cli/help.js` — `ticket` usage and the `queue next` lines
- `lib/cli/completion.js` — `ticket check` completion
- `bin/concertino` — registers `ticket`
- `core/scripts/lib/ticket-lookup.cjs` — exports the transport, scrubbing and id shape
- `scripts/concertino/lib/ticket-lookup.cjs` — rendered copy
- `core/commands/ticket.md` — how mechanical work is marked
- `docs/ticket-check.md` — new
- `docs/queue.md` — `next` and the check
- `skills/concertino-fleet-driver/SKILL.md` — what exit 3 and exit 1 of `next` mean; check before a named dispatch
- `test/ticket-check.test.js` — rules in both directions, drift test (new)
- `test/ticket-check-cli.test.js` — the command against stubbed trackers (new)
- `test/queue-ready.test.js` — `next` with the check (new)
- `test/support/ready-fixture.js` — invented tickets and stubs (new)
- `test/support/stub-https.cjs` — answers per ticket id
- `test/queue-fixture.js` — `local` provider config; the real Linear key is removed from the env

## Timing (task 2.2)

Real `concertino ticket check CON-336` (read-only, this branch's bin, whole command including Node start), measured
on one machine at night: 0.244 s, 0.191 s, 0.194 s. Each answered `CON-336 is ready`, exit 0.

## Choices the design did not spell out

- A `Blocked by: #<n>` line that falls inside the Agent notes still blocks (an appended line under an unclosed notes
  heading is not lost). An unreadable one there is ignored.
- A later paragraph with a bold label ends a part, except `Why` or `Done when` that hold nothing yet (evaluation 1).
