## Why

A lane with a small internal question waits until the owner is back, because the driver may only triage a follow-up or
grant one extra round. The owner asked that the driver may also decide easily reversed internal choices while they are
away, and see each one afterwards.

## What Changes

- A raising agent can mark a question `internal=true undo="<how to reverse it>"`.
- `concertino rule` accepts a marked question's option while the owner is away, unless a structural refusal applies.
- New command `concertino away`: `open` (raises the question the owner answers by form), `close`, and with no argument
  the state plus every driver ruling since the owner went away.
- Away counts only on the owner's verified form answer, lasts at most 12 hours, and ends when closed or when the owner
  answers any other concertino form.
- The roles that raise say when to mark; the fleet-driver skill says when the driver may rule a marked choice, and when
  to open, close and list. Neither may mark or rule anything on the owner's list of subjects.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `driver-rulings`: marked internal choices, the away period, the list of rulings.

## Impact

- `core/scripts/lib/answer-policy.json`, `core/scripts/lib/answer-verify.cjs` (and their rendered copies).
- `lib/ask/rule.js`, `lib/ask/register.js`, new `lib/ask/away.js`, new `lib/cli/away.js`, `bin/concertino`, help and
  completion, `lib/ui/store.js` (one filter).
- `core/roles/orchestrator.md`, `skills/concertino-fleet-driver/SKILL.md`, `docs/driver-rulings.md`.
- No new dependency. Gate checks are unchanged.
