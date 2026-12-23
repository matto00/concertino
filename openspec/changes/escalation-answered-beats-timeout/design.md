## Context

`metricsFor()` (`lib/ui/screens/fleet/metrics.js`) walks each run's events (sorted by `t` by the reducer) and mutates one history entry per raise. The `escalation.answered` branch already overrides an earlier timeout. The `escalation.timeout` branch is unconditional, so it also overrides an earlier answer. CON-309 and CON-320 narrowed the writer-side window in `emit-event.sh`, but the log is append-only and check-then-write across processes, and old logs already exist, so the reader must decide precedence itself.

## Goals / Non-Goals

**Goals:** `answered` wins over `timeout` for the same escalation in either order.

**Non-Goals:** changing event writers; rewriting existing logs; changing the live-banner fold in `reducer.js` (both kinds already just clear the shown escalation, so it is order-independent); changing how a second `answered` is handled.

## Decisions

In the `escalation.timeout` branch, skip the event when the target entry already holds an answer (`target.resolved && !target.timedOut`). The state needed already exists on the entry, so no new field is added and the entry shape that other tests compare exactly is unchanged. Alternative considered: a second pass collecting answered ids before the walk; rejected as more code for the same result.

The guard is on the entry, so it covers id-paired resolutions. The id-less fallback closes its `open` pointer on an answer, so a later id-less timeout cannot reach that entry anyway.

## Risks / Trade-offs

A timeout after an answer is now ignored in history only; the raw event stays in the log and still shows in the drill-down timeline, which is correct for an append-only record.
