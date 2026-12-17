## Why

`concertino answer` always records an answer against the last escalation raised for a ticket. With two escalations open, the first answer can land on the wrong one, and the second answer is refused. A ruling the owner made is then missing from the log, or recorded against a different question.

## What Changes

- `concertino answer` accepts `--escalation-id <id>` and records the answer against exactly that escalation.
- An unknown or already answered id is refused, and the message lists the open escalations.
- With no id, the command answers the latest escalation when it is the only open one. When an older one is open too, it records nothing and lists them, each with a ready-to-run command.
- A misspelled option is refused instead of ignored.
- Answers are stored per escalation, so each open escalation has its own answer. `answer.json` stays the file the poll loop and the dashboard use for the latest raise.
- A gate answer clears a gate only when its escalation was raised after that gate's latest verdict.
- The dashboard keeps showing the latest escalation when an older one is answered.

## Capabilities

### Modified Capabilities

- `escalation-answer-cli`: id targeting, attribution and refusal rules.
- `escalation-resolution-telemetry`: an answer references the escalation it was given for, not always the last raise.
- `cross-screen-escalation`: the dashboard acts only on the escalation it shows.
- `escalation-bubble-up`: `--await` is unchanged only while its raise is the latest.
- `multi-part-escalation`: a blocked waiter takes only its own escalation's answer.
- `gate-verdict-assertion`: an answer to an escalation older than the latest verdict does not clear the gate.

## Impact

`lib/cli/answer.js`, `lib/cli/help.js`, `lib/ui/store.js`, `lib/ui/reducer.js`, `lib/ui/controllers/escalation.js`, `core/scripts/emit-event.sh`, `core/scripts/lib/gate-verdicts.cjs`, `core/roles/orchestrator.md`, docs, and their tests.
