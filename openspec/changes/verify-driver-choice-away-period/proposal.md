## Why

`concertino rule` records a driver's choice on a marked question only while the owner is away. `concertino verify` does not check this, so a single driver line in a run log reads as a valid ruling at any time.

## What Changes

- `verify` accepts a driver ruling on a marked question only when the line's time falls inside an away period opened by the owner's verified form answer. Otherwise it is a mismatch (exit 12).
- The away rules (what opens a period, when it ends) move into `core/scripts/lib/answer-verify.cjs`, used by both `verify` and `concertino away`/`rule`, so they exist once.
- `docs/driver-rulings.md` says what `verify` checks and what a forged line can still do.
- Unchanged: when `rule` and `away` act, the policy decisions (extra rounds, triage), the owner's answers and the gate checks.

## Capabilities

### New Capabilities

### Modified Capabilities
- `driver-rulings`: adds what `verify` requires of a marked internal choice.

## Impact

`core/scripts/lib/answer-verify.cjs`, `lib/ask/away.js`, `lib/ui/store.js`, `test/away.test.js`, `docs/driver-rulings.md`. No new files in consumer projects, no new dependency.
