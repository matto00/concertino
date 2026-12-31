# test-runner Specification

## Purpose
Defines how `npm test` finds, schedules, times out and reports the repository's test files, so that running them in parallel never lets a test go unrun or a failure go unnoticed.

## Requirements

### Requirement: Test files are found by name
`npm test` SHALL run every file under `test/` whose name ends in `.test.js` or `.test.sh`, without a list of files in `package.json`. A file that is deliberately left out SHALL be listed with its reason, and a listed file that does not exist SHALL fail the run.

#### Scenario: New test file
- **WHEN** a new `*.test.sh` or `*.test.js` file is added under `test/`
- **THEN** the next `npm test` runs it without any other edit

#### Scenario: Nothing to run
- **WHEN** no test file is found, or a file named on the command line or in the left-out list does not exist
- **THEN** the run exits non-zero and says which

### Requirement: Files run in parallel within the available cores
The runner SHALL run several test files at a time. The default number SHALL follow the cores available to the process (honouring CPU affinity), SHALL be at most 4, and outside CI SHALL leave at least one of the machine's cores free. `TEST_JOBS` SHALL set the number by hand. A file that cannot run beside others SHALL run alone, listed with its reason.

#### Scenario: Restricted affinity
- **WHEN** the runner is started under `taskset` with three cores
- **THEN** it runs at most three files at a time

#### Scenario: Manual setting
- **WHEN** `TEST_JOBS=2` is set
- **THEN** it runs at most two files at a time

### Requirement: Every failure fails the run and is shown under the file's name
The run SHALL exit non-zero if any file exits non-zero, is killed by a signal, cannot be started, or runs longer than the per-file time limit. A hung file and the processes in its group SHALL be stopped with SIGTERM first and SIGKILL only after a grace period, so that the test's exit handlers can run. Each file's full output SHALL be printed under its name, and the summary SHALL name every failed file with the reason. One failure SHALL NOT stop the other files.

#### Scenario: One file fails
- **WHEN** one of several files exits non-zero
- **THEN** all others still run, the failing file's output is shown under its name, and the run exits non-zero

#### Scenario: One file hangs
- **WHEN** a file runs past the time limit
- **THEN** its process group gets SIGTERM, its exit handlers run, anything still alive is killed after the grace period, the file is reported as timed out, and the run exits non-zero

#### Scenario: Run is stopped
- **WHEN** the runner receives SIGINT, SIGTERM or SIGHUP
- **THEN** it stops the process groups it started in the same way, waits for them, and exits non-zero

### Requirement: Required check names still cover the whole suite
CI SHALL report the checks `test (16)` and `test (22)`, and each SHALL be successful only if every test file ran and passed on that Node version.

#### Scenario: A part does not pass
- **WHEN** any part of the suite for one Node version fails, is cancelled or is skipped
- **THEN** that version's required check is not successful

### Requirement: A run leaves no folder in the temp folder
The runner SHALL give each test file its own temp folder through `TMPDIR` and SHALL remove it when the file and its process group have ended, however they ended. A folder that cannot be removed SHALL fail that file and be named. A test SHALL fail when a file under `test/` names `/tmp` as the place to make a folder or unsets `TMPDIR`.

#### Scenario: A failing file leaves folders
- **WHEN** a test file makes a folder under `TMPDIR` and then fails, crashes, times out or is stopped
- **THEN** after the run the folder is gone

#### Scenario: A file goes around TMPDIR
- **WHEN** a file under `test/` makes a folder with a `/tmp` path of its own
- **THEN** the guard test fails and names the file
