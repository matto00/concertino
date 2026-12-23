## Why

The escalation history walk lets whichever resolution event comes last win. An `escalation.timeout` written after an `escalation.answered` for the same `escalation_id` erases the answer and reports `timedOut: true` for an escalation a human answered.

## What Changes

- The history walk in `metricsFor()` gets an explicit precedence rule: an answer beats a timeout for the same escalation, in either order.
- A test reproduces the answered-then-timeout order; the false code comment claiming that order cannot occur is corrected.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `fleet-metrics-escalation-history`: resolution precedence between `answered` and `timeout` becomes independent of event order.

## Impact

`lib/ui/screens/fleet/metrics.js` and `test/fleet.test.js`. No change to event writers, the log format, or any script.
