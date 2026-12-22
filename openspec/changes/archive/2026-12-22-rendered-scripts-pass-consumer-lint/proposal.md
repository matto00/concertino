## Why

The scripts `concertino sync` renders into a consuming repo fail that repo's root `eslint .` (34 errors at c1565af under helio's config: `no-unused-vars`, `no-control-regex`, `no-useless-escape`). Where the pre-commit hook lints, every lane commit fails.

## What Changes

- Fix every violation in `core/scripts/**` (and the tracked rendered copies in `scripts/concertino/`) with no behaviour change.
- Add a zero-dependency test that renders into a scratch directory and fails on an unused binding (and on the other two shapes found) in any rendered JavaScript file.

## Capabilities

### New Capabilities
- `rendered-scripts-lint-clean`: rendered JavaScript passes a typical consuming repo's ESLint recommended rules.

### Modified Capabilities

## Impact

`core/scripts/*.cjs`, `core/scripts/lib/*`, their rendered copies, a new test plus a test-support checker, `package.json` only if the test list needs it. No new dependency. Agent-guard files are edited syntactically only; what the guard allows or refuses does not change.
