## Why

The event log is the record every gate is audited from. Today `emit-event.sh` reports success whether or not the event was written: in normal mode it exits 0 when the log is unwritable, the disk is full, the run folder cannot be created, the main checkout cannot be found, or the ticket id is missing or malformed. It also prints nothing on success, so a caller has no way to confirm a write except to inspect the log, which lives in the main checkout rather than the worktree. A role that cannot tell retries, and a retried verdict is recorded twice. 15 recorded runs hold such a repeat (CON-192 and 11 helio runs among them). The original diagnosis, "exit 1 after a successful append", does not reproduce; see ticket.md.

## What Changes

- **BREAKING (exit status)**: `emit-event.sh`'s plain event write exits non-zero, with a one-line reason on stderr, whenever the event the caller gave is not in the log: no kind, no main checkout, missing or malformed ticket (including one that does not end in a digit), a run folder that cannot be created, a failed append, or a line over the 4000-byte cap (the existing `truncated:true` marker is still written, but the call is not reported as a success). The documented refusals stay non-zero. The header's "ALWAYS exits 0" contract is replaced.
- The plain event write prints exactly one line on stdout when the event is in the log: `RECORDED kind=<kind> ticket=<TICKET> t=<ms>`.
- The escalation modes keep their stdout and exit contracts, except that their shared early checks (ticket, main checkout, run folder) now exit non-zero instead of 0.
- A shared reader helper ignores an immediate identical repeat of a `verdict` event. `check-gate-verdicts.sh` (through `gate-verdicts.cjs`) and the dashboard's verdict rates use it. The raw log and the timeline views are unchanged.
- `concertino answer` no longer prints "recorded" when the `escalation.answered` write failed (CON-311, which falls out of this change).
- The role texts that emit verdicts say how to read the new status and confirmation, and to run the emit as its own command.

## Capabilities

### New Capabilities
- `emit-write-status`: what `emit-event.sh`'s exit status and stdout report about whether an event was written, and how log readers treat an immediate identical repeat of a verdict.

### Modified Capabilities
- `ticket-id-path-safety`: an invalid ticket id now exits non-zero with a reason instead of exiting 0 silently. Still nothing is created or written. The case-canonicalisation scenario that cited the silent drop is updated to match.
- `escalation-answer-cli`: `concertino answer` reports a failed `escalation.answered` write instead of claiming it was recorded.
- `escalation-resolution-telemetry`: a lost `escalation.answered` write may fail `concertino answer` (only that caller), and the early checks' exit codes change before a raise.
- `delivery-stale-base-warning`: its stated reason ("`emit-event.sh` already exits 0 in normal mode") becomes false; the rule stands, now through `|| true` and a discarded stdout.

## Impact

- `core/scripts/emit-event.sh` and its tracked rendered copy `scripts/concertino/emit-event.sh`.
- New `core/scripts/lib/verdict-repeats.cjs` (and its rendered copy); `core/scripts/lib/gate-verdicts.cjs`; `lib/ui/screens/fleet/metrics.js`; `lib/cli/answer.js`.
- Callers checked: every script caller already ends in `|| true` or ignores the status (assert-phase, cleanup, setup-worktree, start-servers, report-cost, answer.js). The four shell scripts do not redirect the emitter's stdout, so each of their plain-emit call sites gains `>/dev/null` to keep their `PASS`/`READY` output byte-identical (design Decision 2a). Role texts: evaluator, skeptic, auditor, orchestrator; `core/scripts/README.md`.
- Consuming repos: on their next `concertino sync` they get the new scripts. Their next lane's `run.start` carries a new `instrumentation_digest`. No `schema.change` is emitted, because that event marks a local patch, not a sync (design Decision 6, corrected during execution).
