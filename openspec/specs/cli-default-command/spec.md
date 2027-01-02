# cli-default-command Specification

## Purpose
Defines the CLI's default entry-point behavior — bare `concertino` prints
the fleet snapshot — and requires every registered subcommand to be
discoverable from top-level help, shell completions, and the README.
## Requirements
### Requirement: Bare `concertino` prints the fleet snapshot
Running `concertino` with no subcommand SHALL do exactly what `concertino
fleet` does, with the same flags, **except** when `--help` or `-h` is also
present with no subcommand token, in which case the CLI SHALL print the same
aggregate output as `concertino help` and exit 0.
`concertino help` and `concertino --version` SHALL continue to require being
typed explicitly and SHALL be unaffected by this default.

#### Scenario: No arguments
- **WHEN** a user runs `concertino` with no subcommand and no flags
- **THEN** the output and exit status are those of `concertino fleet`

#### Scenario: `--out` on the bare form
- **WHEN** a user runs `concertino --out=/some/path` with no subcommand
- **THEN** the snapshot is of `/some/path`, as `concertino fleet --out=/some/path` would be

#### Scenario: `help` and `--version` remain explicit
- **WHEN** a user runs `concertino help` or `concertino --version`
- **THEN** the help text or version string is printed

#### Scenario: Bare `--help` shows aggregate help
- **WHEN** a user runs bare `concertino --help` or `concertino -h` (no subcommand token)
- **THEN** the CLI prints the same aggregate output as `concertino help` and exits 0

### Requirement: Every registered subcommand is discoverable
Every subcommand dispatched in `bin/concertino`'s command table SHALL appear
in the top-level help text (`lib/cli/help.js`), every shell completion
script (`lib/cli/completion.js`'s fish/zsh/bash output), and `README.md`'s
`## CLI reference` section.

#### Scenario: Completion covers every dispatched subcommand
- **WHEN** the set of subcommands in `lib/cli/completion.js`'s `CMDS` list is
  compared against `bin/concertino`'s dispatch `if/else` chain
- **THEN** every dispatched subcommand (including `prune`, `eject` and
  `migrate`) appears in `CMDS`

#### Scenario: Help text covers every dispatched subcommand
- **WHEN** the top-level help text is compared against `bin/concertino`'s
  dispatch `if/else` chain
- **THEN** every dispatched subcommand has a corresponding entry in the help
  output

#### Scenario: README's CLI reference covers every dispatched subcommand
- **WHEN** `README.md`'s `## CLI reference` section is compared against
  `bin/concertino`'s dispatch `if/else` chain
- **THEN** every dispatched subcommand, including `prune`, has a corresponding
  entry, and the bare-invocation/`fleet` relationship is documented there too
