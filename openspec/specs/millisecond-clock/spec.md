# millisecond-clock Specification

## Purpose
Defines where the procedure scripts get a millisecond timestamp, and what that value must be on GNU, uutils and BSD `date` and on bash 5.

## Requirements

### Requirement: Procedure scripts share one millisecond clock
Every procedure script in `core/scripts/` that needs a millisecond timestamp SHALL take it from `now_ms` in `core/scripts/lib/now-ms.sh`. `now_ms` SHALL print the Unix time in milliseconds, with the milliseconds zero-padded and truncated, followed by nothing else. No script, test or skill SHALL build a millisecond timestamp with `date`'s `%3N`.

#### Scenario: First 100 ms of a second with uutils date
- **WHEN** bash has no `EPOCHREALTIME`, `date` renders `%3N` without leading zeros, and the time is 1797390220.005123456
- **THEN** `now_ms` prints `1797390220005`

#### Scenario: GNU date
- **WHEN** bash has no `EPOCHREALTIME` and `date` is GNU date
- **THEN** `now_ms` prints the current time in milliseconds from `date`, without starting node

#### Scenario: BSD date without %N
- **WHEN** bash has no `EPOCHREALTIME` and `date +%s%N` prints a literal `N`
- **THEN** `now_ms` prints the current time in milliseconds from node

#### Scenario: A date that drops digits of %N
- **WHEN** bash has no `EPOCHREALTIME` and `date +%s%N` prints fewer than 19 digits
- **THEN** that value is not used

### Requirement: The common path starts no process
When bash provides `EPOCHREALTIME` (bash 5 and later), `now_ms` SHALL use it and SHALL start neither `date` nor node. It SHALL accept any decimal separator that the locale puts in the value.

#### Scenario: bash 5
- **WHEN** `now_ms` runs in bash 5 with no `date` and no `node` on `PATH`
- **THEN** it prints the current time in milliseconds

#### Scenario: A locale with a comma
- **WHEN** `EPOCHREALTIME` reads `1797390220,005123`
- **THEN** `now_ms` prints `1797390220005`

### Requirement: emit-event.sh writes valid events without the shared clock
When `lib/now-ms.sh` is not beside `emit-event.sh`, the script SHALL still write each event with a numeric `t`, in whole seconds times 1000, and SHALL exit as it does with the file present.

#### Scenario: The script is copied on its own
- **WHEN** a copy of `emit-event.sh` with no `lib/` directory beside it emits an event
- **THEN** the written line parses as JSON, its `t` is a number within a few seconds of the current time, and the exit code is 0
