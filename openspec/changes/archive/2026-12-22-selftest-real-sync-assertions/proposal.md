## Why

`npm run test:selftest` runs `concertino sync --dry-run` against `config/examples/helio.json`. It writes nothing and checks only the process exit status, so it can fail on a crash or a config-validation error but never on wrong, missing or empty rendered output. CI does not run it either.

## What Changes

- Replace the `test:selftest` command with a committed test script that runs a real sync into a fresh temporary directory and asserts on the files written: expected file set, count, non-emptiness, config-derived values, and no unrendered template placeholders.
- Commit red cases that feed the same check deliberately broken input (corrupted template, removed source file, broken config) and require it to fail for the stated reason.
- Run the check as part of `npm test`, so PR CI runs it.
- Correct the `CONTRIBUTING.md` description of the command.

## Capabilities

### New Capabilities
- `renderer-selftest`: the repo's self-check of `concertino sync` renders real files and can fail.

### Modified Capabilities

## Impact

`package.json`, a new script under `test/`, `CONTRIBUTING.md`. No change to `lib/`, `core/`, adapters, permissions, settings or the agent guard. No new dependency; Node 16 and 22 both supported.
