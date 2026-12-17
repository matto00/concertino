## Why

A blocked `emit-event.sh escalation --await` writes its question to the log and installs its kill handler only afterwards. A kill in between leaves an open question that nothing ever closes, and the CON-216 test W7.5 makes main's CI fail at random because of it.

## What Changes

- The kill handler is installed before the question is written. It knows whether the question reached the log, so a kill before that records nothing and a kill after it records one `escalation.timeout`.
- A signal that lands while the question is being written is remembered and acted on right after the write.
- A second signal while the handler runs is ignored, so it cannot add or damage an event.
- A kill, or the deadline, never writes a timeout for a question whose answer is already recorded.
- A kill while the answer is being recorded no longer loses both the answer event and the timeout event.
- Tests that stop the script at chosen points replace the timing assumptions.

## Capabilities

### Modified Capabilities

- `escalation-resolution-telemetry`: when a killed or expired `--await` call records a timeout, and when it must not.

## Impact

`core/scripts/emit-event.sh`, its tracked copy `scripts/concertino/emit-event.sh`, `test/scripts/`, `package.json`. No change to `lib/`, to the event format or to the files under `.concertino/runs/`.
