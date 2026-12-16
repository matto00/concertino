# Design

## Root cause

`now_ms()` falls back to node only when the output of `date +%s%3N` contains an `N` or is empty. uutils `date` 0.10.0 gives neither. It gives three digits that are wrong:

| fraction | GNU `%3N` | uutils 0.10.0 `%3N` | `%N`, both |
|---|---|---|---|
| .005123456 | 005 | 512 | 005123456 |
| .050123456 | 050 | 501 | 050123456 |
| .123456789 | 123 | 123 | 123456789 |

A start at .095123456 reads as .951. An end at .120 in the same second reads as .120. The duration is -831, not 25. Crossing into a new second is not needed.

The check "duration_ms non-negative" exists in two suites, and both have failed on CI for this reason:

- `test/scripts/start-servers.test.sh` (line 77, the reuse branch of `start-servers.sh`): all four red main runs, 47035115043, 47287347483, 49677096975 and 49706688500.
- `test/scripts/assert-phase.test.sh` (line 74): PR run 47277265927, attempt 1.

The ticket names only `assert-phase.sh`. That is right for the PR run and wrong for main.

Two consequences for the fix. A length check on `%3N` cannot catch it, because the length is right. And clamping a negative duration to 0 would hide it while `t`, ids and deadlines stayed wrong.

## Decisions

### D1. One shared `core/scripts/lib/now-ms.sh`

The four copies were kept apart so that "these procedure scripts stay standalone". That reason no longer holds: all four already source files from `lib/`. `concertino sync` renders `lib/` recursively, and `setup-worktree.sh` copies every path in the render manifest. The worktree copy arrives with the script that needs it.

A fixture in our own tests that copies a script by hand must also copy `lib/now-ms.sh`. 
`emit-event.sh` is the one script that works today with no `lib/` beside it: the failed `source` is not fatal there and it still writes a valid event. It must keep doing so, because it has to exit 0 and must never write a corrupt line. So after its `source` line it defines a whole-second `now_ms` if the shared one is missing. The other three scripts already need their `lib/` files and get no such fallback.

### D2. Source order

1. `EPOCHREALTIME`, when bash is 5 or later. It is a shell variable, so it starts no program. It always has six fraction digits. The separator follows the locale, so take the digits and drop the last three rather than matching a dot. Require exactly 16 digits.
   The version check matters: in bash 3.2 or 4 the name is an ordinary variable that could be inherited from the environment.
2. `date +%s%N`, accepted only as exactly 19 digits (10 for seconds, 9 for nanoseconds). Keep the first 13. `%N` is correct in uutils. BSD `date` prints a literal `N`, which fails the check. If a `date` ever drops zeros here, the length check does catch it, unlike with `%3N`.
3. `node`, as before. This covers macOS with bash 3.2, the only case that still starts node, as it does today.
4. Whole seconds times 1000, when node fails as well. `cleanup.sh` used to print 0 here, which would make its settle loop never reach its deadline.

Nothing is printed to stderr and the function never fails, because `assert-phase.sh` and `cleanup.sh` run under `set -e`.

### D3. No clamp

`duration_ms` stays a plain difference. A clamp would hide the next fault of this kind. What remains is a real step of the system clock during a gate (for example NTP), which no cheap clock in bash avoids. That is accepted and stated.

### D4. Other clocks

- `test/scripts/phase4-teardown-guard.test.sh` (`%s%3N`) and `test/scripts/cleanup.test.sh` (`%s%N`, correct but with no BSD path) use the shared helper.
- `skills/concertino-fleet-driver/SKILL.md` has a one-line `run.end` example using `%s%3N`. It becomes whole seconds times 1000, which is enough for a manual marker.
- `cleanup.sh` `other_runs_live` uses whole seconds times 1000: correct, unchanged.
- JavaScript uses `Date.now()`: correct, unchanged.
- Dated plans under `docs/superpowers/plans/` are a historical record and stay.
- Comments that say `now_ms()` is "copied rather than imported" are corrected.

### D5. Readers

`t` is compared as a number in `lib/ui/` and `lib/cli/`, sorted in `lib/ui/reducer.js`, and matched as `[0-9]+` in `cleanup.sh`. The fleet pane in `hooks/fleet-pane/*.ts` also treats it as a number. None depends on the digit count. The wrong values were under one second off, so staleness checks in hours were not affected; ordering within a second and `duration_ms` were.

## Testing

New suite `test/scripts/now-ms.test.sh`, in the `npm test` chain directly before `assert-phase.test.sh`, so its host line is in the log even when a later suite fails.

- The stub `date` answers `+%s%3N` and `+%s%N` for a scripted list of instants and passes everything else to the real `date`. It has three modes: uutils, GNU and BSD.
- `BASH_ENV` pointing at a file that says `unset EPOCHREALTIME` makes a bash 5 script take the `date` path, so the fallback is tested through the real scripts and not only in isolation.
- Red cases, through the real scripts: `assert-phase.sh`, and `start-servers.sh` on its reuse branch, each with the uutils stub, first reading at .095123456 and second at .120000000. Before the fix `duration_ms` is -831 in both. After it, exactly 25.
- Missing helper: a copy of `emit-event.sh` with no `lib/` beside it writes a line that parses as JSON with a numeric `t`, and exits 0.
- Host line: `date -d @1797390220.005123456` with both formats, plus the first line of `date --version`. Printed, not asserted, because `-d` is not portable.
- A guard that no clock call matching `date` followed by `%3N` on the same non-comment line remains in `core/`, `scripts/concertino/`, `skills/`, `hooks/`, `lib/`, `bin/` and `test/`, apart from the new suite.

The two existing "duration_ms non-negative" assertions are not touched.

## Risks

- A bash 5 build without `EPOCHREALTIME` or with a different shape: the digit check sends it to `date`.
- A missed fixture that copies a script without the new file. For `emit-event.sh` it gets whole seconds and the suite stays green, so the suite does not show the omission. Task 2.5 lists the fixtures by name.
