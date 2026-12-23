## Why

A round-N design-gate skeptic learns of earlier objections only through what the orchestrator relays. The orchestrator is the refuted party, so an argument it drops is never adjudicated and REFUTE then CONFIRM looks like resolution (CON-199).

## What Changes

- A new script `core/scripts/prior-reports.sh <change-dir> skeptic-design` prints every existing report of that kind, in round order, with its path and full contents.
- The skeptic role, at `GATE=design`, runs it before reviewing, dispositions every prior change request (RESOLVED or UNRESOLVED, quoted), REFUTEs on any UNRESOLVED one, and rules on criterion drift. Every design report records the selection criterion as stated in the artifacts it reviewed.
- The orchestrator role stops being a source of prior objections: it does not restate them in a design-gate spawn input, and anything it adds is labelled context that cannot replace a report.

Non-goals: no change to the final gate, to verdict events, to the scripts that decide whether a PR may open or merge, to permissions or the agent guard, and no event deduplication.

## Capabilities

### New Capabilities

- `design-gate-prior-reports`: a later design-gate round reads and dispositions every earlier design report itself.

### Modified Capabilities

(none)

## Impact

`core/scripts/prior-reports.sh` (new) and its rendered copy `scripts/concertino/prior-reports.sh`; `core/roles/skeptic.md`; `core/roles/orchestrator.md`; `core/scripts/README.md` and rendered README; `test/scripts/prior-reports.test.sh` (new); `package.json` test list.
