## Why

`concertino doctor` reads only the plugin's `installPath`. Claude Code loads a relative-path plugin of a local
marketplace in place from the folder, so `doctor` can fail for a hook that is in fact loaded. See `ticket.md`.

## What Changes

- `lib/cli/ask-doctor.js` decides which copy of each enabled concertino plugin Claude Code uses, and checks that copy.
- A third outcome, "cannot tell": a warning that names both copies.
- `docs/form-answers.md` says when an update is needed and when a new session is enough.
- Tests for each case, with a stub `claude`.

## Capabilities

### New Capabilities

### Modified Capabilities
- `form-answer-record`: the requirement "Doctor checks the hook" checks the copy Claude Code uses.

## Impact

`lib/cli/ask-doctor.js`, `test/ask-doctor.test.js`, `docs/form-answers.md`. No plugin version bump: the plugin's hooks
do not use this file. `lib/cli/doctor.js` is unchanged.
