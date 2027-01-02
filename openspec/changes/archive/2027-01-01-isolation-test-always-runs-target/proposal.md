## Why

`test-gate-in-isolation.sh` can report PASS for a target it never ran: a non-executable `.cjs` file, a non-executable file of unknown type, or an executable file whose shebang interpreter is missing. The transcript then holds only the shell's error, with verdict PASS.

## What Changes

- A `.cjs` target is started directly, as today, only when it is executable and names an interpreter after `#!`. Otherwise it runs with `node`.
- Before running, the helper checks a short, listed set of conditions under which the target cannot be started. If one holds, it does not run it, records verdict FAIL with the reason, and exits non-zero naming the target. A failed exec (a wrong-format binary) is recognised after the run from the shell's own message, and gets the same result. A start failure outside these (for example a wrapper interpreter that starts and then fails) is still recorded as a run and can pass, which falls short of the ticket's "never a pass" for those cases.
- The transcript's tripwire line loses its bold markers, so the delivery gate's `**PASS**` search can no longer be satisfied by that line in a failing transcript.

## Capabilities

### Modified Capabilities

- `gate-chain-live-infra-classification`: the isolation-test helper fails a target that the listed checks show cannot be started.

## Impact

`core/scripts/test-gate-in-isolation.sh`, its rendered copy `scripts/concertino/test-gate-in-isolation.sh`, `test/scripts/test-gate-in-isolation.test.sh`. The hook-shaped environment is unchanged. `assert-phase.sh` is not touched.
