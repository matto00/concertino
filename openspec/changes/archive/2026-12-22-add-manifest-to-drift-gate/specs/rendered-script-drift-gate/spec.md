## MODIFIED Requirements

### Requirement: The repo's own test suite fails on rendered-script drift
The repository SHALL carry a check that, for every file under `core/scripts/**`, compares it byte-for-byte against the correspondingly-named file under `scripts/concertino/**`, and separately asserts that every rendered file whose name ends in `.sh` is executable, and fails when either check fails. The check SHALL NOT compare the two files' modes for equality: the renderer forces every rendered `.sh` to mode 0755 irrespective of the core file's own mode, so mode equality would report a correctly-rendered file as drifted and its stated remedy could not clear the report. That check SHALL be registered in the `test` script of `package.json` so it runs as part of routine verification, not only in an on-demand diagnostic command.

The check SHALL enumerate the files to compare from `core/scripts/**` only. A file present under `scripts/concertino/` with no `core/scripts/` counterpart — `.concertino.env` and `speeds.json`, which are config-derived render products — SHALL therefore be out of scope of that comparison by construction, without needing to be named in any exclusion list. The render manifest is also outside the comparison and is checked separately, as defined under "The gate covers the render manifest".

#### Scenario: Trees agree
- **WHEN** every file under `core/scripts/**` is byte-identical to its `scripts/concertino/**` counterpart
- **THEN** the check SHALL exit zero

#### Scenario: A rendered copy has gone stale
- **WHEN** a file under `core/scripts/**` differs in content from its rendered counterpart
- **THEN** the check SHALL exit non-zero and SHALL name the offending path

#### Scenario: A rendered script is not executable
- **WHEN** a rendered `scripts/concertino/**` file ending in `.sh` is not executable
- **THEN** the check SHALL exit non-zero and SHALL name the offending path, whatever the mode of its core counterpart

#### Scenario: A non-executable core file with an executable render is not reported
- **WHEN** a `core/scripts/**` file is not executable, its rendered counterpart is executable, and their contents are identical
- **THEN** the check SHALL NOT report that file, since this is exactly what the renderer produces

#### Scenario: Config-derived render products are not reported
- **WHEN** `scripts/concertino/.concertino.env` or `scripts/concertino/speeds.json` is present with no `core/scripts/` counterpart
- **THEN** the check SHALL NOT report either file, at any content

### Requirement: The failure message states the remedy and does not invite a hand-edit
When the check fails on rendered-script drift (a content, executable-bit or missing-counterpart failure) it SHALL instruct the reader to run `concertino sync` and commit the resulting render as its own reviewable diff. It SHALL NOT instruct or suggest editing a file under `scripts/concertino/` directly, since that directory is a render target whose local edits the next `concertino sync` silently erases. A render-manifest failure has its own message, defined under "The gate covers the render manifest", because the manifest is never committed.

#### Scenario: Remedy is named on failure
- **WHEN** the check fails on rendered-script drift
- **THEN** its output SHALL name `concertino sync` as the remedy and SHALL describe committing the render as a separate reviewable diff

## ADDED Requirements

### Requirement: The gate covers the render manifest
The rendered-script drift check SHALL name `scripts/concertino/.instrumentation-manifest.json` explicitly. It SHALL fail when git does not ignore that path or tracks it. When the file is present it SHALL fail on unexpected drift: the file does not parse or lacks `files`, `digest` or `rendered`; `digest` is not the aggregate of its `files`; a recorded script hash matches neither the script on disk nor any committed version of that path; a `.sh` file on disk is neither recorded nor committed with that content; `rendered` omits the manifest itself or an untracked rendered core script; or a listed path does not exist. A script present on disk whose recorded hash is an earlier committed version, and a committed script not yet recorded, SHALL be printed as a note and SHALL NOT fail the check. When the file is absent, as in a fresh clone or CI, the content checks SHALL be reported as skipped. A failure SHALL name the file, give `concertino sync` as the remedy including the `--config=... --out=...` form for a worktree, and SHALL NOT tell the reader to commit the manifest.

#### Scenario: A synced checkout passes
- **WHEN** the manifest matches the rendered tree and git ignores it
- **THEN** the check SHALL exit zero

#### Scenario: Scripts updated by git since the last sync
- **WHEN** a recorded hash is that of an earlier committed version of the script
- **THEN** the check SHALL exit zero and print a note naming the manifest and that script

#### Scenario: A hash that nothing explains
- **WHEN** a recorded hash matches neither the script on disk nor any committed version of it
- **THEN** the check SHALL exit non-zero and name the manifest and that script

#### Scenario: A rendered list with a gap
- **WHEN** `rendered` omits an untracked rendered core script or lists a path that does not exist
- **THEN** the check SHALL exit non-zero and name that path

#### Scenario: No manifest
- **WHEN** the manifest file is absent
- **THEN** the content checks SHALL be reported as skipped and SHALL NOT fail the check

#### Scenario: The manifest stops being ignored
- **WHEN** git does not ignore the manifest path, or tracks it
- **THEN** the check SHALL exit non-zero and name the manifest
