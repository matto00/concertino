# CON-351: A new worktree without its own packages silently borrows the main checkout's

## Description

Priority: Medium.

A lane worktree lives inside the main checkout. If it has no `node_modules` of its own at the root, Node finds the main checkout's, which can hold other versions. On 2026-12-29 this gave at least two lanes of a consuming project false lint and formatting errors (Prettier 3.10.3 instead of 3.8.5), and it can also hide real ones.

Related: twice in two days an agent ran `npm install` in a scratch folder without a `package.json`, and npm changed the main checkout's packages. That project now has a guard file, `.concertino/scratch/package.json`, that stops npm there.

## Acceptance criteria

1. `setup-worktree.sh` installs the packages at each place the project names, or fails clearly when they are missing. The time it adds is written down.
2. It uses the lock file and never changes it.
3. A project without npm is not affected.
4. The guard file, or something as good, is part of the setup instead of a hand-made file in one project.

## Constraints from the delivery driver (claims to verify)

- A project that has not set the places behaves as today or gets a clear message; existing projects must not start failing on their next setup without being told how to fix it.
- A setup that fails halfway must not leave a worktree that later looks finished. Resuming a run must not reinstall for nothing.
- An install runs package scripts from the lock file's packages; name it in the design.
- The guard is written into other people's repositories: git-ignored there, never overwriting an existing file.
- Tests must not download packages (local fixture or stand-in for `npm`).
- Public repository: no private data and no local machine paths in committed files. No closing keywords for other tickets.
