## 1. Test first

- [x] 1.1 Add a test to `test/fleet.test.js`: raise, `answered` (chat), then `timeout` for the same `escalation_id`; assert `resolved`, `timedOut: false`, the decision, `resolutionChannel` and `resolvedAt` of the answer. Run it and record that it fails before the fix.

## 2. Fix

- [x] 2.1 In `lib/ui/screens/fleet/metrics.js`, make the `escalation.timeout` branch leave an already-answered entry unchanged, and correct the block comment that says a timeout cannot follow an answer.

## 3. Verify

- [x] 3.1 Confirm the existing timeout-only and timeout-then-answered tests still pass, and run the affected suites in chunks.
