# cli-shell-completions Specification

## Purpose
Defines which subcommands and flags each generated shell completion script
(`concertino completion <fish|zsh|bash>`) offers, and which flags complete a
fixed value list, so tab-completion stays consistent across all three shells
and every command that takes its own flags.

## Requirements
### Requirement: Per-command flag completion parity across shells
`concertino completion <fish|zsh|bash>` SHALL offer a per-command
flag/value completion entry for every concertino subcommand that takes its
own flags beyond the globally-completed `--out`/`--config`, in all three
supported shells (fish, zsh, bash) — not just a subset of commands.

#### Scenario: prune completion offers --dry-run
- **WHEN** a user runs `concertino completion fish` (or `zsh`, or `bash`)
  and inspects the generated script
- **THEN** the script offers `--dry-run` when completing flags for the
  `prune` subcommand

#### Scenario: migrate completion offers --dry-run
- **WHEN** a user runs `concertino completion fish` (or `zsh`, or `bash`)
  and inspects the generated script
- **THEN** the script offers `--dry-run` when completing flags for the
  `migrate` subcommand

#### Scenario: eject completion offers --role
- **WHEN** a user runs `concertino completion fish` (or `zsh`, or `bash`)
  and inspects the generated script
- **THEN** the script offers `--role` when completing flags for the `eject`
  subcommand

### Requirement: eject --role completes the five role names
`eject --role=<...>` completion SHALL complete exactly the five concertino
agent role names: `orchestrator`, `executor`, `evaluator`, `skeptic`,
`auditor`, in every shell that offers value completion for `--role`.

#### Scenario: role value completion
- **WHEN** a user runs `concertino completion fish` (or `zsh`, or `bash`)
  and inspects the generated script's `--role` value completion
- **THEN** the offered values are exactly `orchestrator`, `executor`,
  `evaluator`, `skeptic`, `auditor`

### Requirement: existing completion behavior unchanged
Adding the new per-command entries SHALL NOT change the existing generated
completion output for `sync`, `update`, `diff`, `init`, `gates`,
`completion`, or the top-level subcommand/description list.

#### Scenario: existing commands' completions still present
- **WHEN** a user runs `concertino completion fish` (or `zsh`, or `bash`)
  and inspects the generated script
- **THEN** the existing `sync`/`update`/`diff`/`init`/`gates`/`completion`
  flag-completion entries and the top-level `CMDS`/`DESC`-derived
  subcommand list are present and unchanged

