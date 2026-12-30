## Why

A lane worktree inside the main checkout that lacks its own `node_modules` silently resolves the main checkout's packages, giving false or hidden lint and test results. `worktree.linkModules` already names package folders, but a failed install is only a note, a half-installed folder is skipped on the next run, a drifted main checkout is copied as-is, and an unnamed package folder is borrowed without a word.

## What Changes

- Each npm folder (a `package.json` and an npm lock file) named in `worktree.linkModules` is installed from the lock file, or setup fails with the folder, the reason and the fix. No new config setting.
- A named `node_modules` whose packages are missing because no package manager's lock file exists also fails setup. pnpm, yarn and bun projects are not affected.
- `assert-phase.sh setup` fails while an install is unfinished.
- The hardlink copy is used only when the main checkout's installed packages match the lock file; otherwise `npm ci`.
- An interrupted or failed install is redone on the next setup; a finished one is not repeated.
- A package folder with a lock file that is not named and not installed gets a warning with the exact config change. It does not fail.
- Setup writes a git-ignored guard `package.json` into the main checkout's `.concertino/scratch/`, never overwriting one.
- Setup prints the time each folder took; the docs record measured times.
- **BREAKING (only for a project with a failing install today):** a named folder whose `npm ci` fails, or that is missing and has no lock file, now fails setup instead of printing a note.

## Capabilities

### New Capabilities

- `worktree-packages`: how a new worktree gets its own installed packages, and how the main checkout is guarded from stray npm installs.

### Modified Capabilities

None.

## Impact

`core/scripts/setup-worktree.sh`, a new `core/scripts/lib/installed-tree.cjs`, `core/scripts/stack.sh`, `core/scripts/assert-phase.sh`, their rendered copies under `scripts/concertino/`, tests, `config/concertino.schema.json` (description only), `docs/config-reference.md`, `docs/ticket-stacks.md` and the scripts READMEs. No role files, no `render.js`, no fleet-driver skill.
