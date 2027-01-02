## Why

The example configs ship a `validateCmd`, and no test runs it. In `config/examples/concertino.json`, a form that openspec rejects, such as `openspec validate --change "<NAME>"`, passes every existing check.

## What Changes

- `test/scripts/openspec-validate-cmd.test.sh` runs the `validateCmd` of every example config that has one against a synthetic change, and says so when openspec is absent and it did not run them.
- `docs/config-reference.md` warns, at `validateCmd`, that `--changes` validates every change, not the named one.

No product code and no configured command changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

None. The requirement already exists in `spec-provider-commands`; this adds a test of it (`skip_specs: true`).

## Impact

Tests and documentation only.
