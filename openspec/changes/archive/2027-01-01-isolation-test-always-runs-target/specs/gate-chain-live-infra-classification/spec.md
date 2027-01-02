## ADDED Requirements

### Requirement: The isolation-test helper fails a target it can tell cannot be started
`test-gate-in-isolation.sh` SHALL run `.js` and `.mjs` targets with `node` and `.sh` targets with `bash`, and a `.cjs` target with `node` unless it is both executable and starts with `#!` followed by a non-blank character; other targets, and such a `.cjs`, SHALL be started directly. The helper SHALL exit non-zero with a message naming the target, and record a transcript without a pass verdict, when one of these holds: the target is not readable by the helper (it is then reported as one that could not be run even when it would run, such as a compiled program with mode 111); `node` or `bash`, where chosen, is missing; a directly started target is not executable, names a `#!` interpreter that is not an executable file, or uses `env` with a name that has no executable file on `PATH` (after `-S`, the first word that is neither `-i` nor a `NAME=value` assignment, with no check from the first word containing a quote, a backslash or `$`, or from a `PATH=` assignment; otherwise the rest of the line on Linux and its first word on macOS; names starting with `-` or containing `=` are not checked; after `-i` the name is looked up on the system default `PATH`). It SHALL do the same when a run ends with 126 or 127 and its output opens with the helper's own path and then names the target, which is the shell reporting a failed exec. The check catches only the start failures listed here; any other can still be recorded as a pass, for example: other `env` options (such as `-S -u FOO missing-tool`), a missing name behind a quoted word or a `PATH=` assignment, an interpreter that starts and then fails, and a file bash does not take for binary. Behaviour on macOS is reasoned, not tested. The exit status of a target that was started SHALL stay informational, 126 and 127 included.

#### Scenario: Non-executable .cjs target
- **WHEN** the target is a `.cjs` file without the executable bit
- **THEN** it is run with `node` and its output is in the transcript

#### Scenario: Target that cannot be started
- **WHEN** the target is a non-executable file of another type, or names a missing interpreter
- **THEN** the helper exits non-zero, names the target, and the transcript contains no `**PASS**`

#### Scenario: Wrong-format binary
- **WHEN** the target is an executable binary that the shell refuses to execute
- **THEN** the helper exits non-zero, names the target, and the transcript contains no `**PASS**`

#### Scenario: Started target that exits 126 or 127
- **WHEN** the target runs and exits 126 or 127 without corrupting the fixture
- **THEN** the verdict is PASS and the exit status is recorded
