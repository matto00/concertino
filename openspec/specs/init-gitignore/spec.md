# init-gitignore Specification

## Purpose
Keeps Concertino working state and config-derived files out of a consuming project's git history, and reports when working state is exposed.

## Requirements

### Requirement: init ignores working state
`concertino init` SHALL append a marked block to the project's `.gitignore`, creating the file if needed, that ignores the contents of `.concertino/` except `.concertino/roles/`, plus `concertino.config.json` and the config-derived files under `scripts/concertino/`. It SHALL NOT ignore any rendered script, agent or command file.

#### Scenario: fresh project
- **WHEN** `init` runs in a git repository with no `.gitignore`
- **THEN** git ignores `.concertino/cache/`, `runs/`, `worktrees/` and the config-derived files, and does not ignore `.concertino/roles/`, `scripts/concertino/*.sh` or the agent files

#### Scenario: lanes still set up
- **WHEN** the render is committed after `init` and a worktree is set up
- **THEN** setup succeeds and the ignored rendered files are present in the worktree

### Requirement: the block is append-only and idempotent
`init` SHALL NOT change existing `.gitignore` content, SHALL NOT add a pattern the file already covers or negates, and SHALL add nothing when its block is already present.

#### Scenario: re-run
- **WHEN** `init` runs twice
- **THEN** `.gitignore` is byte-identical after the second run

#### Scenario: already covered
- **WHEN** `.gitignore` already contains `.concertino/`
- **THEN** no `.concertino` pattern or negation is added

#### Scenario: roles already ignored
- **WHEN** `.gitignore` ignores `.concertino/roles/` but not `.concertino/`
- **THEN** `/.concertino/*` is added without the negation and git still ignores the role files

#### Scenario: parent directory re-included
- **WHEN** `.gitignore` has `/scripts/*` and `!/scripts/concertino/`
- **THEN** the config-derived file patterns are still added and the rendered `.sh` files stay unignored

### Requirement: doctor reports exposed working state
`concertino doctor` SHALL warn, without failing, when the project is a git repository and git does not ignore `.concertino/cache/`, `runs/` or `worktrees/`.

#### Scenario: not ignored
- **WHEN** `doctor` runs in a repository whose ignore rules do not cover `.concertino/`
- **THEN** it prints a warning naming the exposed directories and its exit status is unchanged

#### Scenario: not a repository
- **WHEN** the project is not a git repository
- **THEN** `doctor` prints neither the warning nor an ok line for this check
