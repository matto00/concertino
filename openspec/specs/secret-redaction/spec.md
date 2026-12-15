# secret-redaction Specification

## Purpose
Mask secret-shaped strings in evidence before it is stored outside the worktree.

## Requirements

### Requirement: Persisted evidence is redacted
`persist-evidence.sh` SHALL replace secret-shaped strings (known token formats, private key blocks, URL passwords, and values assigned to secret-named variables) with `[REDACTED:<kind>]` in the copy it writes. It SHALL NOT change the source, and SHALL NOT print a masked value.

#### Scenario: Evidence holds a token
- **WHEN** a report containing an Anthropic-shaped key is persisted
- **THEN** the copy holds `[REDACTED:anthropic-key]`, the source is unchanged, and stdout is the single `READY ref=` line

#### Scenario: Evidence holds no secret
- **WHEN** a report with no match is persisted
- **THEN** the copy is byte-identical and keeps its mtime

#### Scenario: Retried persist
- **WHEN** the same secret-bearing source is persisted twice with `--no-clobber`
- **THEN** the second call succeeds and changes nothing

#### Scenario: Redactor cannot run
- **WHEN** the redactor fails
- **THEN** persist prints `FAIL`, exits non-zero and writes no copy
