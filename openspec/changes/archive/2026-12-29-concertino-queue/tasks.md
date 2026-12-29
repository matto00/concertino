## 1. Queue core

- [x] 1.1 `lib/queue/file.js`: read/validate (missing vs unreadable), lock, atomic write, log append (design D2)
- [x] 1.2 `lib/queue/state.js`: merged detection and state derivation, listing order, busy count, silent runs, claims (D3, D4, D5, D7)

## 2. CLI

- [x] 2.1 `lib/cli/queue.js`: show (text and `--json`), `add`, `set`, `move`, `drop`, `plan` (D5)
- [x] 2.2 `next` with claim, lock and the parked follow-up check (D5, D6)
- [x] 2.3 Register in `bin/concertino`, `lib/cli/help.js`, `lib/cli/completion.js`
- [x] 2.4 `queue` field in `concertino fleet --json` (D7)
- [x] 2.5 Doctor probes the two queue files (D8)

## 3. Tests (temporary directories only, never the live `.concertino`)

- [x] 3.1 One test per spec scenario, including two real processes calling `next` at once and a process killed during writes (assert a later write succeeds)
- [x] 3.2 Commands, numbering, loops, lapsed/spent claims, stale/empty lock, mention-only subjects, dismissed and silent runs, no base ref, unknown ids such as `STACK-3`

## 4. Docs and skill

- [x] 4.1 `docs/queue.md` and a short README pointer
- [x] 4.2 Fleet-driver skill sections 1 and 11 use the queue (small, local edit)

## 5. Settled after the design gate (skeptic-design-2 notes; binding)

- [x] 5.1 An entry with an unlapsed claim and no run is listed among the live tickets (unnumbered), reads `running`, and counts in `busy`; test `next` with one lane and one unlapsed claim exits 3
- [x] 5.2 Skill: set a hold on a ticket that should not be retried after a failed run (it reads `ready` again)
- [x] 5.3 `docs/queue.md` states two limits: a landed ticket with a still-running teardown shows `landed`, not `needs-you`; a ticket reopened after its merge cannot be queued again
