## Why

A refusal costs a full round whatever it is about. About half of sampled final refusals needed only wording or record
fixes, and design refusals do not fall with more rounds.

## What Changes

- Skeptic and evaluator verdict events carry `round` and `findings`, each finding with a `class`.
- The emitter refuses a refusal with no blocking finding, a confirmation with one, and a `record` finding on any file
  other than the change's own planning documents, reports or evidence.
- A confirmed review may list `Fix before merge` edits. They are made once and no gate runs again.
- Design and final gates have two rounds at every speed. From round two, a new finding on unchanged text blocks only as
  `security` or `behaviour`.
- `concertino report rounds` reports rounds per ticket, gate re-runs after the PR and defects found after merge.
- **BREAKING** for role prompts rendered before this change: a skeptic or evaluator refusal that names no finding is
  refused. `concertino sync` updates prompts and scripts together. Old events still read.

## Capabilities

### New Capabilities

- `blocking-rule`: finding classes, the record-file check, verdicts, Fix before merge, rounds, and the report.

### Modified Capabilities

- `verdict-category`: skeptic and evaluator verdicts no longer require `category`; auditor verdicts still do.
- `emit-write-status`: a verdict's repeat identity leaves out the emitter-computed `round` and `tree`.

## Impact

`core/scripts/emit-event.sh` and a new `core/scripts/lib` module, their rendered copies, the skeptic, evaluator,
executor and orchestrator roles, budget defaults and docs, `lib/cli/report.js`.
