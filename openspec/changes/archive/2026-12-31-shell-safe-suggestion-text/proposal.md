## Why

The role instructions tell agents to type text from reviewers, tickets and pages between quotes in shell commands. A backtick or `$(...)` in that text runs on the owner's machine.

## What Changes

- Every such place in the shipped instructions now has the agent write the text to a file with the Write tool and pass `"$(cat "<text-file>")"` (or `git commit -F`, `--body-file`).
- The triage block takes `TRIAGE_JSON` from the script's last line only, so a multi-line description can neither forge it nor lose lines from the shown context.
- A test refuses a double-quoted placeholder in the shipped instructions that is not on a known-safe list (and a `="..."` value), and runs the documented triage command with hostile text.
- No script and no CLI argument changes.

## Capabilities

### New Capabilities

- `command-free-text`: how shipped instructions pass free text to a shell command.

### Modified Capabilities

(none)

## Impact

`core/roles/orchestrator.md`, `core/roles/executor.md`, `core/laws/ticket-drafting-escalation.md`, `lib/cli/render.js` (fixture block; also reword one role line whose inserted block left text on a fence's closing line), `adapters/claude-code/command.md`, `skills/concertino-fleet-driver/SKILL.md`, one new test file.
