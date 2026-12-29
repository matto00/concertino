# Record the owner's form answers with a hook

## Why

The driver retypes the owner's answer into the run log. Auto mode has refused that, and answers have been logged under the wrong name.

## What Changes

- New command `concertino ask <escalation-id>`: registers wording and option meanings, prints the AskUserQuestion input.
- New plugin command hooks on `AskUserQuestion` (PreToolUse and PostToolUse) that record a matching answer.
- New policy file with fixed descriptions for options that pass a refused gate.
- `concertino doctor` checks the hook.
- Plugin version bump, so an installed copy can receive the hook.
- Current answer paths are unchanged; no gate reads the new record.

## Capabilities

### New Capabilities

- `form-answer-record`: registering a form question and recording the owner's answer by hook.

### Modified Capabilities

## Impact

New files under `lib/ask/` and `hooks/`; small edits to the CLI dispatcher and help, `hooks/hooks.json`, `lib/cli/doctor.js`, `lib/ui/escalations.js`, `core/scripts/lib/gate-verdicts.cjs` (and its rendered copy), `package.json`, plugin manifests, docs.
