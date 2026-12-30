## Why

`stale_check` in `check-gate-verdicts.sh` excludes the whole planning root from the reviewed-versus-shipped comparison. The root holds the change's spec deltas and the binding specs, so a spec edited after the final review passes as reviewed.

## What Changes

- The comparison also covers spec material under the planning root: change spec deltas and binding specs.
- Archiving after review is recognised: a delta that only moved into the archive is unchanged, and a binding spec must equal the reviewed delta applied to the current base.
- Everything else under the planning root stays ignored.
- The same function serves single runs, stack runs and stack offers, so all three are covered.

## Capabilities

### New Capabilities

(none)

### Modified Capabilities

- `verdict-sha-binding`: what "reviewed source moved" covers under the planning root.

## Impact

- `core/scripts/check-gate-verdicts.sh`, a new `core/scripts/lib/spec-review.cjs`, their rendered copies under `scripts/concertino/`, `core/scripts/README.md`, tests.
- No change to role files, `render.js` or the fleet-driver skill. No new dependency: the `openspec` binary is not run by the check.
