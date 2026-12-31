# claude-code-only Specification

## Purpose
Concertino renders for Claude Code only and refuses a config that names a removed harness or provider.

## Requirements

### Requirement: Concertino renders for Claude Code only

`concertino sync`, `diff` and `eject` SHALL render only the Claude Code layout, and no command SHALL offer another
harness or a model provider.

#### Scenario: A sync writes no other harness's files
- **WHEN** `concertino sync` runs with a valid config
- **THEN** it writes no `.codex/`, `.opencode/`, `opencode.json` or `AGENTS.md` file
- **AND** the rendered `.concertino.env` and `speeds.json` carry no harness or provider setting

#### Scenario: An old event log is still read
- **WHEN** a `run.start` event carries `harness` or `provider` fields
- **THEN** readers ignore them and show the run

### Requirement: A config naming a removed harness or provider is refused

`sync`, `diff`, `eject`, `validate`, `doctor`, `migrate` and `update` SHALL report each `harnesses` entry other than
`claude-code` that names a removed harness, each `models` or `modelTiers` key for one, `providers.ollama`, and a
`dashboard.launchCommand` that starts one, with the config file path, the line number and what to delete. `sync`,
`diff`, `eject`, `migrate` and `update` SHALL write nothing and exit non-zero.

#### Scenario: A config lists a removed harness
- **WHEN** the config's `harnesses` array lists `codex` on line 4
- **THEN** `concertino sync` exits non-zero and names the file, line 4 and `codex`

#### Scenario: A config that only lists Claude Code keeps working
- **WHEN** the config has `"harnesses": ["claude-code"]`, or no `harnesses` key
- **THEN** `concertino sync` succeeds

#### Scenario: A write command cannot add a removed value
- **WHEN** `concertino update harnesses=codex` runs
- **THEN** the config file is unchanged and the command exits non-zero
- **AND** `concertino migrate` never adds a `harnesses`, `providers`, `models.codex` or `modelTiers.opencode` key
