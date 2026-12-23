- `lib/ui/screens/fleet/metrics.js` — the `escalation.timeout` branch skips an already-answered entry; block comment corrected.
- `test/fleet.test.js` — regression test for the answered-then-timeout order.

## Root cause

The `escalation.timeout` branch of `buildEscalationHistory` (history walk, reader layer) overwrote the entry unconditionally, so a timeout written after an answer erased it.

- Probe: add the regression test, then `nice -n 19 node --test --test-concurrency=2 test/fleet.test.js` before the fix.
- Probe output: `not ok 85 - ... a timeout written after the answer on the SAME escalation_id does not overwrite it (CON-201)`; `error: 'a late timeout must not supersede the answer'`, `expected: false`, `actual: true` (367 tests, 366 pass, 1 fail).
- After the fix: 367 tests, 367 pass, 0 fail.
