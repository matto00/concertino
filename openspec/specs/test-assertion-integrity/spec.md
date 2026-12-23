# test-assertion-integrity Specification

## Purpose
Keeps shell test helpers from reporting a pass, or a zero count, when the search they stand on could not be performed.

## Requirements

### Requirement: A search that cannot run is a failure
Every search-based assertion helper in the shell test suite, positive or negative, SHALL record a failure when the search cannot be performed (missing or unreadable input, or a search command that errors or is absent), and the failure SHALL say that it could not search and include the captured error text.

#### Scenario: Negative assertion over a missing file
- **WHEN** a "does not contain" helper is pointed at a file that does not exist
- **THEN** it records a failure naming the file, not a pass

#### Scenario: Broken search command
- **WHEN** the search command exits with an error status
- **THEN** both positive and negative helpers record a failure that carries the command's error output

### Requirement: A failed read is not an empty answer
A helper whose empty or negative result is what some assertion expects SHALL, when it cannot perform the read, yield a result that does not satisfy that assertion, and SHALL report the error.

#### Scenario: Absence check through a broken read
- **WHEN** such a helper is given a repository or file that does not exist, or its command errors
- **THEN** its result is neither empty nor "no"

### Requirement: Counting helpers never turn an error into zero
A counting helper, whatever command it counts with, SHALL yield a non-numeric value and report the error when it cannot count. A helper for which an absent file legitimately means zero SHALL say so in its definition, SHALL yield zero only when a directory the test fixture created contains the counted path and the file has not been written, and SHALL still report every other error. Two failed counts SHALL NOT compare equal.

#### Scenario: Count over a missing file
- **WHEN** a counting helper that requires its file is pointed at a missing file
- **THEN** its output is not a number

#### Scenario: Count under a directory that does not exist
- **WHEN** an absence-tolerant counter is given a fixture directory that does not exist, or a path outside it
- **THEN** its output is not a number

#### Scenario: Nothing written yet
- **WHEN** the fixture directory exists and neither the counted file nor the directories down to it were ever created
- **THEN** the counter yields 0
