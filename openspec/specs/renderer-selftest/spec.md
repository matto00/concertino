# renderer-selftest Specification

## Purpose
Defines the repository's self-check of `concertino sync`: it renders real files into a throwaway directory and fails when the rendered output is wrong.

## Requirements

### Requirement: Selftest asserts on really rendered output
`npm run test:selftest` SHALL run a non-dry-run sync of the bundled helio example config into a fresh temporary directory and SHALL fail unless the expected role, script and law files are written, are non-empty, carry the config-derived values and contain no unrendered template placeholder. `npm test` SHALL include this check.

#### Scenario: Healthy renderer
- **WHEN** the selftest runs against the repository's own core and example config
- **THEN** it exits 0 having written the files into a temporary directory

#### Scenario: Broken template
- **WHEN** the check is given a core directory whose role template contains an unknown block or a misspelt var placeholder, or lacks a role source
- **THEN** it exits non-zero and names the failed assertion

#### Scenario: Broken config that still syncs
- **WHEN** the check is given a config without `commitTrailer`, so that the sync itself exits 0
- **THEN** the check exits non-zero and names the missing expected value
